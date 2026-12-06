/* Landscape: look up from the vertical feed.
   Everything is stored on the device (localStorage). No accounts, no network calls. */
'use strict';
{
const VERSION = '1.1.0';
const KEY = 'landscape.v1';
const MIN = 60000;
const CAP = 4 * 60 * MIN;            // never credit more than 4 hours to one unseen stretch

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pick = a => a[Math.floor(Math.random() * a.length)];
const f1 = n => Math.round(n * 10) / 10;
const embedded = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const params = new URLSearchParams(location.search);

const mins = ms => Math.max(0, Math.round(ms / MIN));
function dur(ms) {
  const m = mins(ms);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}
function dayStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function shiftDays(t, n) { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return dayStart(d.getTime()); }
const weekday = (t, f = 'long') => new Date(t).toLocaleDateString(undefined, { weekday: f });
const hhmm = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const nwrap = s => esc(s).replace(/phone-down/g, '<span class="nw">phone-down</span>');
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function dayIndex(n) { const d = new Date(); return (d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) % n; }
function whenLabel(t) {
  const diff = Math.round((dayStart(Date.now()) - dayStart(t)) / 86400000), time = hhmm(t);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  if (diff < 7) return `${weekday(t)}, ${time}`;
  return `${new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

/* ---------- content ---------- */
const WHO = {
  partner: { label: 'Partner', with: 'your partner' },
  kids: { label: 'Kids', with: 'your kids' },
  friends: { label: 'Friends', with: 'friends' },
  family: { label: 'Family', with: 'family' },
  work: { label: 'Colleagues', with: 'colleagues' },
  me: { label: 'Just me', with: 'yourself' },
};
const GOALS = [[0, 'Open-ended'], [15, '15 min'], [30, '30 min'], [60, '1 hour']];
const FEEL = ['Not really', 'A little', 'Quite', 'Very'];
const NEEDS = [['break', 'A break'], ['feeling', 'An escape from a feeling'], ['connection', 'Connection'], ['fun', 'Entertainment'], ['habit', "Nothing really. It's habit."]];
const PROMPTS = {
  partner: [
    "What's something small I did recently that you liked?",
    'If we had a free Saturday with zero plans, what would you want to do?',
    "What's been taking up the most space in your head this week?",
    "What's a memory of us you come back to?",
    "What's one thing you're looking forward to this month?",
    'What would make this week feel a little lighter for you?',
    "Where should we go that neither of us has been?",
    "What's something you've wanted to tell me but haven't found the moment for?",
  ],
  kids: [
    'What was the best part of your day, and the hardest part?',
    'If you could make one new rule for our family, what would it be?',
    'Who did you sit with at lunch today? What did you talk about?',
    'If you had a superpower for one day, what would you do with it?',
    "What's something you're good at that grown-ups don't notice?",
    'What made you laugh today?',
    'If our home could talk, what would it say about us?',
    'What should we do together this weekend?',
  ],
  friends: [
    "What's something you've changed your mind about recently?",
    "What's the best thing you've eaten lately?",
    'What are you weirdly excited about right now?',
    "What's a small win from this week that nobody has asked you about?",
    'If you could swap lives with someone for a week, who would it be?',
    "What's a trip you'd take if money and time didn't matter?",
    "What's something you're proud of that you don't talk about much?",
    "What's a story you could tell over and over?",
  ],
  family: [
    "What's a family story we should never forget?",
    'What was life like when you were my age?',
    "What's a tradition you'd like us to start?",
    'Which recipe should be passed down, and who taught it to you?',
    'What were you afraid of as a kid?',
    "What's the best advice anyone in this family ever gave you?",
    "Where would you love for all of us to go together?",
    'Who in the family are you most like?',
  ],
  work: [
    "What's something outside work you're into lately?",
    'What did you want to be when you were a kid?',
    "What's the best advice you've had at work?",
    "What's a skill you'd love to learn this year?",
    "What's your ideal way to spend a Sunday?",
    'What part of your job would surprise people?',
    'What book, show or podcast has stuck with you recently?',
    "What's your favorite place in this city?",
  ],
  me: [
    'Name five things you can see, four you can hear and three you can feel.',
    'Look at something far away for a full minute.',
    "Notice one thing you're glad about right now.",
    'Count ten breaths without trying to change them.',
    'Step outside, even briefly. What is the sky doing?',
    "Think of something you're curious about, and wonder about it for a minute.",
    'Stretch your arms overhead and roll your shoulders, slowly.',
    'Write one sentence about how today actually felt.',
  ],
};

/* ---------- storage ---------- */
function fresh() {
  return {
    v: 1, name: '', onboarded: false,
    settings: { sound: true, haptics: true, look: 'sun', openTo: 'home' },
    lastWith: 'partner', lastGoal: 0, sessions: [], pauses: [], active: null, watch: null, hideInstall: false,
  };
}
function clean(d) {
  const out = Object.assign(fresh(), d);
  out.settings = Object.assign(fresh().settings, d.settings || {});
  out.sessions = Array.isArray(d.sessions) ? d.sessions.filter(s => s && typeof s.start === 'number' && typeof s.presentMs === 'number' && WHO[s.who]) : [];
  out.pauses = Array.isArray(d.pauses) ? d.pauses.filter(p => p && typeof p.at === 'number') : [];
  if (!WHO[out.lastWith]) out.lastWith = 'partner';
  if (!GOALS.some(g => g[0] === out.lastGoal)) out.lastGoal = 0;
  if (out.active && (typeof out.active !== 'object' || !WHO[out.active.who])) out.active = null;
  out.name = typeof out.name === 'string' ? out.name.slice(0, 40) : '';
  return out;
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && typeof d === 'object' ? clean(d) : fresh(); }
  catch (e) { return fresh(); }
}
let db = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* private mode or blocked: keep working in memory */ } }

/* ---------- time of day ---------- */
const SKY = { dawn: '#f6c4b0', day: '#8fc7e8', dusk: '#f6a36b', night: '#1c3058' };
function phaseAt(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 5 && h < 8.5 ? 'dawn' : h >= 8.5 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}
function applyTheme() {
  const p = phaseAt(), look = db.settings.look, root = document.documentElement;
  root.dataset.phase = p;
  root.dataset.ui = look === 'light' ? 'light' : look === 'dark' ? 'dark' : (p === 'night' ? 'dark' : 'light');
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = SKY[p];
  renderGreeting();
}

/* ---------- drawing the landscape ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function smooth(pts) {            // Catmull-Rom: soft, decorative hills
  let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${f1(p1[0] + (p2[0] - p0[0]) / 6)},${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)},${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])},${f1(p2[1])}`;
  }
  return d;
}
function monotone(pts) {          // no overshoot: the data ridge never dips below a real value
  const n = pts.length, dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  }
  let d = `M${f1(pts[0][0])},${f1(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${f1(pts[i][0] + h)},${f1(pts[i][1] + t[i] * h)} ${f1(pts[i + 1][0] - h)},${f1(pts[i + 1][1] - t[i + 1] * h)} ${f1(pts[i + 1][0])},${f1(pts[i + 1][1])}`;
  }
  return d;
}
const line = pts => pts.map(p => `${f1(p[0])},${f1(p[1])}`).join(' L');

/* Draws sky, sun or moon, faceted far mountains, rolling hills and a front ridge.
   With o.data the front ridge is the last 7 days of phone-down time. */
function drawScape(svg, o = {}) {
  if (!svg) return null;
  const box = svg.getBoundingClientRect(), W = Math.round(box.width), H = Math.round(box.height);
  if (W < 10 || H < 10) return null;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const r = rng(o.seed || 7), id = svg.id, base = H - (o.floor || 0);
  const sx = W * (o.sunX ?? 0.74), sy = H * (o.sunY ?? 0.36), sr = Math.max(16, Math.min(W * 0.09, H * 0.12));

  let s = `<defs><radialGradient id="${id}-g"><stop offset="0" class="l-glow" stop-opacity=".55"/><stop offset="1" class="l-glow" stop-opacity="0"/></radialGradient>`
    + `<mask id="${id}-m" maskUnits="userSpaceOnUse" x="${f1(-sr * 2)}" y="${f1(-sr * 2)}" width="${f1(sr * 4)}" height="${f1(sr * 4)}"><circle r="${f1(sr * 0.85)}" fill="#fff"/><circle cx="${f1(sr * 0.4)}" cy="${f1(-sr * 0.28)}" r="${f1(sr * 0.72)}" fill="#000"/></mask></defs>`;
  s += `<rect class="l-sky" width="${W}" height="${H}"/>`;

  let stars = '';
  const ns = Math.round((W * H) / 2600);
  for (let i = 0; i < ns; i++) stars += `<circle cx="${f1(r() * W)}" cy="${f1(r() * base * 0.62)}" r="${f1(0.5 + r() * 1.1)}" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`;
  s += `<g class="l-stars">${stars}</g>`;

  if (o.sun) s += o.sun(sx, sy, sr, id);
  else if (!o.noSun) {
    s += `<circle cx="${f1(sx)}" cy="${f1(sy)}" r="${f1(sr * 3.4)}" fill="url(#${id}-g)"/>`
      + `<circle class="l-sun" cx="${f1(sx)}" cy="${f1(sy)}" r="${f1(sr)}"/>`
      + `<g class="l-moon" transform="translate(${f1(sx)} ${f1(sy)})"><circle r="${f1(sr * 0.85)}" mask="url(#${id}-m)"/></g>`;
  }
  if (!o.bare) {
    // Clouds and birds sit beside and below the sun, away from the headline text above.
    const dir = sx > W / 2 ? -1 : 1;
    const cloud = (x, y, k) => `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k.toFixed(2)})"><ellipse rx="34" ry="10"/><ellipse cx="-11" cy="-7" rx="15" ry="11"/><ellipse cx="9" cy="-10" rx="17" ry="13"/></g>`;
    s += `<g class="l-clouds">${cloud(sx + dir * sr * 2.3, sy + sr * 1.35, 0.85 + r() * 0.3)}${cloud(sx - dir * sr * 0.5, sy + sr * 1.05, 0.55 + r() * 0.2)}</g>`;
    const bird = (dx, dy, k) => `<path transform="translate(${f1(sx + dir * sr * dx)} ${f1(sy + sr * dy)}) scale(${k})" d="M-8,0 Q-4,-5 0,0 Q4,-5 8,0"/>`;
    s += `<g class="l-birds">${bird(2.4, 0.9, 1)}${bird(1.7, 0.45, 0.8)}${bird(3.1, 0.6, 0.7)}</g>`;
  }

  // Far mountains: flat faces, a shadow plane on the side away from the light, a light edge.
  // hs keeps relief in proportion on tall screens.
  const hs = Math.min(H, W * 0.9);
  const farBase = base - hs * 0.17, step = W / Math.max(2, Math.round(W / 140)), far = [];
  let x = -step * 0.6;
  far.push([x, farBase - r() * hs * 0.04]);
  while (x < W + step * 0.2) {
    const px = x + step * (0.35 + r() * 0.3), py = farBase - hs * (0.08 + r() * 0.17);
    const vx = x + step * (0.85 + r() * 0.3), vy = farBase - r() * hs * 0.05;
    far.push([px, py], [vx, vy]);
    x = vx;
  }
  s += `<path class="l-h1" d="M${line(far)} L${f1(far[far.length - 1][0])},${H} L${f1(far[0][0])},${H} Z"/>`;
  const lightFromRight = sx > W / 2, low = farBase + hs * 0.08;
  let shade = '';
  for (let i = 1; i < far.length - 1; i += 2) {
    const [px, py] = far[i], [ax, ay] = far[lightFromRight ? i - 1 : i + 1];
    const mx = px + (ax - px) * (0.16 + r() * 0.14);
    shade += `M${f1(ax)},${f1(ay)} L${f1(px)},${f1(py)} L${f1(mx)},${f1(low)} L${f1(ax)},${f1(low)} Z `;
  }
  s += `<path class="l-h1s" d="${shade}"/><path class="l-edge" d="M${line(far)}"/>`;

  // Rolling middle hills
  const midBase = base - hs * 0.09, k2 = Math.max(3, Math.round(W / 120)), mid = [];
  for (let i = -1; i <= k2 + 1; i++) mid.push([(i * W) / k2, midBase - hs * (0.015 + r() * 0.075)]);
  const midD = smooth(mid);
  s += `<path class="l-h2" d="${midD} L${f1(mid[mid.length - 1][0])},${H} L${f1(mid[0][0])},${H} Z"/><path class="l-edge" d="${midD}"/>`;

  // Front ridge: data when given, gentle ground otherwise
  let geo = null;
  if (o.data) {
    const vals = o.data, max = Math.max(60 * MIN, ...vals), span = H * (o.ridgeTop ?? 0.26);
    const xs = vals.map((_, i) => ((i + 0.5) * W) / vals.length);
    const ys = vals.map(v => base - 16 - (v / max) * span);
    const d = monotone([[-8, ys[0]], ...xs.map((xx, i) => [xx, ys[i]]), [W + 8, ys[ys.length - 1]]]);
    s += `<path class="l-h3" d="${d} L${W + 8},${H} L-8,${H} Z"/><path class="l-edge strong" d="${d}"/>`;
    geo = { xs, ys, W, H };
  } else {
    const k3 = Math.max(3, Math.round(W / 170)), fr = [];
    for (let i = -1; i <= k3 + 1; i++) fr.push([(i * W) / k3, base - 16 - hs * (0.01 + r() * 0.05)]);
    const d = smooth(fr);
    s += `<path class="l-h3" d="${d} L${f1(fr[fr.length - 1][0])},${H} L${f1(fr[0][0])},${H} Z"/><path class="l-edge strong" d="${d}"/>`;
  }
  if (o.after) s += o.after(geo || { W, H });
  svg.innerHTML = s;
  return geo;
}

const isShown = sel => { const el = $(sel); return el && !el.hidden; };
function drawHero() {
  if (!isShown('#view-home')) return;
  // Keep the sun clear of the greeting, even with a long name.
  const hero = $('.hero').getBoundingClientRect(), tb = $('.hero-top').getBoundingClientRect().bottom - hero.top;
  const sr = Math.max(16, Math.min(hero.width * 0.09, hero.height * 0.12));
  const sunY = Math.min(0.5, Math.max(0.36, (tb + sr * 0.75) / hero.height));
  drawScape($('#homeScape'), { seed: 7, data: lastDays().map(d => d.ms), floor: 28, ridgeTop: 0.24, sunX: 0.78, sunY });
}
function drawLearn() { if (isShown('#view-learn')) drawScape($('#learnScape'), { seed: 41, sunX: 0.2, sunY: 0.5, floor: 22 }); }
/* The session sky: a moon that crosses from left to right as phone-down time builds toward the goal (or an hour). */
function drawSessionSky() {
  if (!isShown('#session')) return;
  drawScape($('#sessionSky'), {
    seed: 5, noSun: true, bare: true,
    after: g => {
      RT.sky = { W: g.W, H: g.H };
      const mr = Math.max(14, Math.min(g.W * 0.06, 26));
      return `<g id="sMoon"><circle r="${f1(mr * 2.8)}" fill="url(#sessionSky-g)"/><circle r="${f1(mr)}" fill="#f1e7c6"/></g>`;
    },
  });
  paintClock();
}
function drawOnboard() { if (isShown('#onboard')) drawScape($('#obScape'), { seed: 3, sunY: 0.4 }); }

/* ---------- numbers ---------- */
function lastDays() {
  const today = dayStart(Date.now()), days = [];
  for (let i = -6; i <= 0; i++) days.push({ start: shiftDays(today, i), end: shiftDays(today, i + 1), ms: 0, n: 0, caught: 0 });
  const find = t => days.find(d => t >= d.start && t < d.end);
  for (const s of db.sessions) { const d = find(s.start); if (d) { d.ms += s.presentMs; d.n++; d.caught += s.caught || 0; } }
  for (const p of db.pauses) if (p.outcome === 'resisted') { const d = find(p.at); if (d) d.caught++; }
  return days;
}
function weekStats() {
  const days = lastDays();
  return { days, ms: days.reduce((a, d) => a + d.ms, 0), n: days.reduce((a, d) => a + d.n, 0), caught: days.reduce((a, d) => a + d.caught, 0) };
}
function streak() {
  const set = new Set(db.sessions.map(s => dayStart(s.start)));
  let t = dayStart(Date.now()), n = 0;
  if (!set.has(t)) t = shiftDays(t, -1);
  while (set.has(t)) { n++; t = shiftDays(t, -1); }
  return n;
}

/* ---------- sound and touch ---------- */
let actx = null;
function unlockAudio() {
  if (!db.settings.sound) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); }
  catch (e) { actx = null; }
}
function chime(kind) {
  if (!db.settings.sound || !actx) return;
  try {
    const t0 = actx.currentTime + 0.02;
    const notes = kind === 'goal' ? [523.25, 659.25, 783.99] : kind === 'start' ? [392, 587.33] : [587.33];
    notes.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = t0 + i * 0.16;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 1.6);
    });
  } catch (e) { /* audio is a nicety */ }
}
function buzz(p) {
  if (!db.settings.haptics || !('vibrate' in navigator)) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;   // browsers refuse it before the first tap
  try { navigator.vibrate(p); } catch (e) {}
}
function cue(kind) { chime(kind); buzz(kind === 'goal' ? [40, 90, 40] : 30); }

/* ---------- toast, dialogs, overlays ---------- */
let toastT = 0;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').addEventListener('click', () => { t.hidden = true; action.run(); });
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, action ? 15000 : 3800);
}
function ask(html, onPick) {
  const d = $('#ask');
  $('#askBody').innerHTML = html;
  d._pick = onPick || null;
  // Focus the heading, not the first answer, so nothing looks preselected.
  const h = $('#askBody h2');
  if (h) { h.tabIndex = -1; h.setAttribute('autofocus', ''); }
  if (!d.open) d.showModal();
}
function dismissAsk() {
  const d = $('#ask'), fn = d._pick;
  d._pick = null;
  if (d.open) d.close();
  if (fn) fn(null);
}
let lastFocus = null;
function openOverlay(el) {
  if (el.hidden) lastFocus = document.activeElement;
  el.hidden = false;
  document.body.classList.add('locked');
  $('main').inert = true; $('.tabs').inert = true;
  el.tabIndex = -1;
  requestAnimationFrame(() => el.focus({ preventScroll: true }));
}
function closeOverlay(el) {
  el.hidden = true;
  if ($$('.overlay').every(o => o.hidden)) {
    document.body.classList.remove('locked');
    $('main').inert = false; $('.tabs').inert = false;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
}
function pressed(container, key, value) {
  $$(`${container} [data-${key}]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(value))));
}

/* ---------- tabs ---------- */
function showTab(name) {
  $$('.view').forEach(v => { v.hidden = v.dataset.view !== name; });
  $$('.tab[data-tab]').forEach(t => t.dataset.tab === name ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'));
  window.scrollTo(0, 0);
  if (name === 'home') renderHome();
  if (name === 'journey') renderJourney();
  if (name === 'learn') drawLearn();
}

/* ---------- home ---------- */
function greeting() {
  const h = new Date().getHours();
  const base = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Still up';
  return db.name ? `${base}, ${db.name}` : base;
}
function renderGreeting() { const g = $('#greet'); if (g) g.textContent = greeting(); }
let promptIdx = -1;
function renderPrompt(next) {
  const list = PROMPTS[db.lastWith];
  promptIdx = next ? (promptIdx + 1) % list.length : promptIdx < 0 ? dayIndex(list.length) : promptIdx % list.length;
  $('#promptFor').textContent = db.lastWith === 'me' ? 'Something for you' : `Something to ask ${WHO[db.lastWith].with}`;
  $('#promptText').textContent = list[promptIdx];
}
function renderHome() {
  renderGreeting();
  const w = weekStats();
  $('#weekline').innerHTML = nwrap(w.ms >= MIN
    ? `${dur(w.ms)} phone-down this week${w.caught ? `, ${plural(w.caught, 'reach', 'reaches')} caught` : ''}.`
    : 'Every phone-down minute grows this landscape.');
  $('#whoChips').innerHTML = Object.entries(WHO).map(([k, v]) => `<button class="chip" type="button" data-who="${k}" aria-pressed="${k === db.lastWith}">${esc(v.label)}</button>`).join('');
  $('#goalChips').innerHTML = GOALS.map(([m, l]) => `<button class="chip" type="button" data-goal="${m}" aria-pressed="${m === db.lastGoal}">${esc(l)}</button>`).join('');
  renderPrompt();
  renderInstall();
  drawHero();
}

/* ---------- install ---------- */
let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installHelp() {
  if (isIOS()) return 'In Safari, tap the Share button, then Add to Home Screen.';
  if (installEvt) return 'Install it like an app. It works offline, too.';
  return 'Open your browser menu and choose Install app or Add to Home screen.';
}
function renderInstall() {
  $('#previewNote').hidden = !embedded;
  const show = !embedded && !standalone() && !db.hideInstall;
  $('#installCard').hidden = !show;
  if (!show) return;
  $('#installText').textContent = `${installHelp()} Then put it where your video app used to be.`;
  $('#installBtn').hidden = !installEvt;
}
function renderInstallSet() {
  const show = !standalone();
  $('#installSet').hidden = !show;
  if (!show) return;
  $('#installSetText').textContent = embedded ? `Installing works once Landscape is on its own website. ${installHelp()}` : installHelp();
  $('#installBtn2').hidden = !installEvt;
}
async function promptInstall() {
  if (!installEvt) return;
  installEvt.prompt();
  try { await installEvt.userChoice; } catch (e) {}
  installEvt = null;
  renderInstall(); renderInstallSet();
}

/* ---------- journey ---------- */
let selDay = 6;
const FEEL_WORD = { them: ['not really connected', 'a little connected', 'quite connected', 'very connected'], me: ['not really present', 'a little present', 'quite present', 'very present'] };
function metaLine(s) {
  const p = [];
  if (s.caught) p.push(`caught ${plural(s.caught, 'reach', 'reaches')}`);
  if (s.slips) p.push(`the feed won ${times(s.slips)}`);
  if (s.feeling) p.push(`felt ${FEEL_WORD[s.who === 'me' ? 'me' : 'them'][s.feeling - 1]}`);
  if (!p.length) return '';
  const t = p.join(', ');
  return `${t[0].toUpperCase()}${t.slice(1)}.`;
}
function drawWeek() {
  if (!isShown('#view-journey')) return;
  const days = lastDays();
  drawScape($('#weekSvg'), {
    seed: 23, data: days.map(d => d.ms), ridgeTop: 0.42, sunX: 0.16, sunY: 0.2,
    after: g => {
      let m = '';
      g.xs.forEach((x, i) => { if (days[i].ms > 0 && i !== selDay) m += `<circle class="mk" cx="${f1(x)}" cy="${f1(g.ys[i])}" r="4"/>`; });
      const x = g.xs[selDay], y = g.ys[selDay], d = days[selDay];
      const lx = Math.min(g.W - 48, Math.max(48, x));
      m += `<line class="mk-line" x1="${f1(x)}" x2="${f1(x)}" y1="${f1(y - 9)}" y2="${f1(y - 24)}"/>`
        + `<text class="mk-label" x="${f1(lx)}" y="${f1(y - 31)}" text-anchor="middle">${esc(d.ms >= MIN ? dur(d.ms) : 'None yet')}</text>`
        + `<circle class="mk sel" cx="${f1(x)}" cy="${f1(y)}" r="6"/>`;
      return m;
    },
  });
  $('#weekSvg').setAttribute('aria-label', `Phone-down minutes, last 7 days: ${days.map((d, i) => `${i === 6 ? 'today' : weekday(d.start)} ${mins(d.ms)}`).join(', ')}.`);
}
function renderReadout(days) {
  const d = days[selDay];
  let t = `${selDay === 6 ? 'Today' : weekday(d.start)}: ${d.ms >= MIN ? `${dur(d.ms)} phone-down` : 'no phone-down time'}`;
  if (d.n > 1) t += ` across ${d.n} sessions`;
  if (d.caught) t += `, ${plural(d.caught, 'reach', 'reaches')} caught`;
  $('#dayReadout').innerHTML = nwrap(`${t}.`);
}
function selectDay(i) {
  selDay = Math.max(0, Math.min(6, i));
  pressed('#dayBtns', 'day', selDay);
  renderReadout(lastDays());
  drawWeek();
}
function pickDayAt(e) {
  const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left) / (r.width / 7));
  if (i !== selDay && i >= 0 && i <= 6) selectDay(i);
}
function renderJourney() {
  const w = weekStats(), st = streak(), since = w.days[0].start;
  $('#jTotal').innerHTML = nwrap(w.ms >= MIN ? `${dur(w.ms)} phone-down in the last 7 days` : 'Nothing yet in the last 7 days');
  $('#sampleNote').hidden = !db.sessions.some(s => s.sample) && !db.pauses.some(p => p.sample);
  $('#dayBtns').innerHTML = w.days.map((d, i) => {
    const name = i === 6 ? 'Today' : weekday(d.start);
    return `<button class="day" type="button" data-day="${i}" aria-pressed="${i === selDay}" aria-label="${esc(name)}, ${mins(d.ms)} minutes">${esc(i === 6 ? 'Today' : weekday(d.start, 'short'))}</button>`;
  }).join('');
  renderReadout(w.days);
  const figs = [[dur(w.ms), 'phone-down'], [String(w.caught), w.caught === 1 ? 'reach caught' : 'reaches caught'], [plural(st, 'day', 'days'), 'in a row']];
  $('#figures').innerHTML = figs.map(([n, l]) => `<div><div class="fig-n">${esc(n)}</div><div class="fig-l">${esc(l)}</div></div>`).join('');

  const by = {};
  db.sessions.forEach(s => { if (s.start >= since) by[s.who] = (by[s.who] || 0) + s.presentMs; });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  $('#whoSection').hidden = !rows.length;
  if (rows.length) {
    const top = rows[0][1] || 1;
    $('#whoBars').innerHTML = rows.map(([k, ms]) => `<div class="bar-row"><span>${esc(WHO[k].label)}</span><div class="bar"><i data-w="${Math.max(3, (ms / top) * 100).toFixed(1)}"></i></div><span class="bar-v">${esc(dur(ms))}</span></div>`).join('');
    $$('#whoBars i').forEach(i => { i.style.width = `${i.dataset.w}%`; });
  }

  const watches = db.pauses.filter(p => p.outcome === 'watch' && p.at >= since && typeof p.actualMin === 'number');
  $('#watchSection').hidden = !watches.length;
  if (watches.length) {
    const kept = watches.filter(p => p.actualMin <= p.limitMin + 1).length;
    const tail = kept === watches.length ? (watches.length === 1 ? 'and kept to your limit.' : 'and kept to your limit every time.')
      : kept === 0 ? 'and went over each time. A shorter limit might be easier to keep.' : `and kept to your limit ${times(kept)}.`;
    $('#watchText').textContent = `You chose to watch ${times(watches.length)} this week ${tail}`;
  }

  const list = [...db.sessions].sort((a, b) => b.start - a.start).slice(0, 12);
  $('#log').innerHTML = list.length
    ? list.map(s => {
      const meta = metaLine(s);
      return `<li><span class="log-who">${esc(WHO[s.who].label)}</span><span class="log-val">${esc(dur(s.presentMs))}</span><span class="log-when">${esc(whenLabel(s.start))}</span>${meta ? `<span class="log-meta">${esc(meta)}</span>` : ''}</li>`;
    }).join('')
    : '<li class="empty">Your sessions will show up here. Start one from the Here tab.</li>';
  drawWeek();
}

/* ---------- phone-down session ----------
   States: probe → flip → down ⇄ up → (flipback | grace) → down … → summary.
   'locked' = screen off while face-down (counts as present); 'away' = left the app while holding it.
   Manual mode (no motion sensor) uses 'manual' in place of 'down'. */
const PRESENT = new Set(['down', 'locked', 'manual']);
const RT = { needPerm: false, tick: 0, sky: null };
const presentNow = a => a.presentMs + (PRESENT.has(a.state) ? Math.min(Date.now() - a.since, CAP) : 0);

const Sensor = {
  on: false, down: null, pend: null, timer: 0, cb: null, last: 0,
  async enable() {
    if (!('DeviceOrientationEvent' in window) || !window.isSecureContext) return 'none';
    const D = window.DeviceOrientationEvent;
    let refused = false;
    if (typeof D.requestPermission === 'function') {   // iOS asks once, and only from a tap
      try { refused = (await D.requestPermission()) !== 'granted'; } catch (e) { refused = true; }
    }
    // Trust real readings over the permission answer: some browsers report "denied" yet still send data.
    const live = await new Promise(res => {
      let done = false;
      const probe = e => {
        if (e.beta == null || e.gamma == null) return;
        done = true; removeEventListener('deviceorientation', probe); res(true);
      };
      addEventListener('deviceorientation', probe);
      setTimeout(() => { if (!done) { removeEventListener('deviceorientation', probe); res(false); } }, 1500);
    });
    return live ? 'ok' : refused ? 'denied' : 'none';
  },
  listen(cb) {
    this.cb = cb;
    if (this.on) return;
    this.on = true; this.down = null; this.pend = null;
    addEventListener('deviceorientation', onOrient);
  },
  stop() {
    this.on = false;
    removeEventListener('deviceorientation', onOrient);
    clearTimeout(this.timer);
    this.pend = null; this.down = null;
  },
};
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  Sensor.last = Date.now();
  // Vertical part of the screen's facing direction: +1 face-up, -1 face-down.
  const z = Math.cos((e.beta * Math.PI) / 180) * Math.cos((e.gamma * Math.PI) / 180);
  const s = Sensor, now = z < -0.72 ? true : z > -0.35 ? false : s.down;
  if (now === null || now === s.down) {
    if (s.pend !== null) { clearTimeout(s.timer); s.pend = null; }
    return;
  }
  if (now === s.pend) return;
  s.pend = now;
  clearTimeout(s.timer);
  s.timer = setTimeout(() => { s.down = now; s.pend = null; if (s.cb) s.cb(now); }, now ? 600 : 1000);
}
function onFace(down) {
  const a = db.active;
  if (!a) return;
  if (down) {
    if (a.state === 'flip') { a.start = a.start || Date.now(); setState('down'); cue('start'); }
    else if (a.state === 'up' || a.state === 'flipback' || a.state === 'grace') {
      if (a.catchable) a.caught++;
      a.catchable = false;
      setState('down'); cue('soft');
    }
  } else if (a.state === 'down') {
    a.pickups++; a.catchable = true;
    setState('up');
  }
}
function setState(next, patch) {
  const a = db.active;
  if (!a) return;
  const now = Date.now();
  if (PRESENT.has(a.state)) a.presentMs += Math.min(now - a.since, CAP);
  a.state = next; a.since = now;
  if (patch) Object.assign(a, patch);
  save();
  if (isShown('#session')) renderSession();
}
function whyManual(reason) {
  if (embedded) return 'Flip detection needs the app on its own website. In this preview, tap Start once your phone is down.';
  if (reason === 'denied') return 'Motion access is off, so tap Start once your phone is down. You can allow it in your browser settings.';
  return "This device can't sense flipping, so tap Start once your phone is down.";
}
async function beginSession() {
  if (db.active) { openSession(); return; }
  unlockAudio();
  const now = Date.now();
  db.active = {
    id: uid(), who: db.lastWith, goalMin: db.lastGoal, created: now, start: 0, end: 0, since: now,
    state: 'probe', mode: 'manual', why: '', presentMs: 0, pickups: 0, caught: 0, slips: 0,
    catchable: false, goalHit: false, graceEnd: 0, graceRang: false, awayFrom: '', awayMs: 0,
  };
  save();
  const pending = Sensor.enable();     // must start inside the tap so iOS will show its prompt
  openSession();
  const res = await pending;
  const a = db.active;
  if (!a || a.state !== 'probe') return;
  if (res === 'ok') { a.mode = 'sensor'; Sensor.listen(onFace); }
  else a.why = whyManual(res);
  setState('flip');
}
function openSession() {
  openOverlay($('#session'));
  drawSessionSky();
  renderSession();
  startTick();
}
function closeSession() {
  stopTick();
  Sensor.stop();
  RT.needPerm = false;
  closeOverlay($('#session'));
}
function resumeSession() {
  const a = db.active;
  if (!a.start && (a.state === 'probe' || a.state === 'flip')) { db.active = null; save(); return; }
  openSession();
  if (a.mode === 'sensor' && a.state !== 'summary') {
    // After a relaunch some phones (iPhone) need one more tap before motion data flows again.
    Sensor.listen(onFace);
    const since = Date.now();
    setTimeout(() => {
      const cur = db.active;
      if (cur && cur.mode === 'sensor' && Sensor.on && Sensor.last < since) { RT.needPerm = true; renderSession(); }
    }, 1700);
  }
  sessionVisible();
}
function sessionHidden() {
  const a = db.active;
  if (!a) return;
  if (a.state === 'down') setState('locked');
  else if (['manual', 'up', 'flipback', 'grace'].includes(a.state)) setState('away', { awayFrom: a.state });
  stopTick();
}
function sessionVisible() {
  const a = db.active;
  if (!a) return;
  if (a.state === 'locked' || a.state === 'down') setState('down');
  else if (a.state === 'away') {
    const away = Date.now() - a.since;
    if (a.awayFrom === 'grace' && Date.now() < a.graceEnd + MIN) setState('grace');
    else if (a.awayFrom === 'manual' && away < 15000) { a.presentMs += away; setState('manual'); }
    else setState('returned', { awayMs: Math.min(away, CAP) });
  } else renderSession();
  startTick();
}
function endSession() {
  const a = db.active;
  if (!a) return;
  if (!a.start) { db.active = null; save(); closeSession(); return; }
  if (PRESENT.has(a.state)) a.presentMs += Math.min(Date.now() - a.since, CAP);
  a.end = Date.now(); a.state = 'summary'; a.since = Date.now();
  Sensor.stop(); RT.needPerm = false;
  save(); renderSession(); cue('soft');
}
function saveSession(feeling) {
  const a = db.active;
  if (!a) return;
  const ms = a.presentMs;
  if (ms >= MIN) {
    db.sessions.push({
      id: a.id, who: a.who, start: a.start || a.created, end: a.end || Date.now(), presentMs: Math.round(ms),
      caught: a.caught, pickups: a.pickups, slips: a.slips, goalMin: a.goalMin, feeling: feeling || null, mode: a.mode,
    });
  }
  db.active = null;
  save(); closeSession(); renderHome();
  if (ms >= MIN) toast(`${dur(ms)} added to your landscape.`);
}
function act(name) {
  const a = db.active;
  if (!a) return;
  const sensing = a.mode === 'sensor' && Sensor.on;
  switch (name) {
    case 'manual':
      Sensor.stop(); RT.needPerm = false;
      a.mode = 'manual'; a.start = a.start || Date.now();
      setState('manual'); cue('start');
      break;
    case 'reach': a.pickups++; a.catchable = true; setState('up'); break;
    case 'putback':
      if (sensing && !RT.needPerm) setState('flipback');
      else { if (a.catchable) a.caught++; a.catchable = false; setState(a.mode === 'sensor' ? 'down' : 'manual'); cue('soft'); }
      break;
    case 'grace': a.catchable = false; setState('grace', { graceEnd: Date.now() + 2 * MIN, graceRang: false }); break;
    case 'back': setState(sensing && !RT.needPerm ? 'flipback' : a.mode === 'sensor' ? 'down' : 'manual'); break;
    case 'present': a.presentMs += Math.min(a.awayMs, CAP); a.awayMs = 0; setState('manual'); break;
    case 'slip': a.slips++; a.awayMs = 0; a.catchable = false; setState(sensing && !RT.needPerm ? 'flipback' : a.mode === 'sensor' ? 'down' : 'manual'); break;
    case 'noslip': a.awayMs = 0; a.catchable = false; setState(sensing && !RT.needPerm ? 'flipback' : a.mode === 'sensor' ? 'down' : 'manual'); break;
    case 'resume':
      Sensor.enable().then(res => {
        if (res === 'ok') { RT.needPerm = false; Sensor.listen(onFace); toast('Flip detection is back on.'); }
        else { RT.needPerm = false; a.mode = 'manual'; if (a.state === 'down') setState('manual'); toast('Motion access is off, so tap when you reach for your phone.'); }
        renderSession();
      });
      break;
    case 'save': saveSession(null); break;
    case 'discard': db.active = null; save(); closeSession(); break;
  }
}
const FLIPPER = '<div class="flipper" aria-hidden="true"><div class="flip-phone"><div class="face front"><i></i></div><div class="face back"><i></i></div></div><div class="flip-shadow"></div></div>';
const goalLabel = m => (m === 60 ? '1 hour' : `${m} minutes`);
function timerHTML(a) {
  const goal = a.goalMin ? `<p class="s-cap">${a.goalHit ? 'Goal reached. Stay as long as you like.' : `Goal: ${goalLabel(a.goalMin)}`}</p>` : '';
  return `<div class="timer" id="sTimer">${clock(presentNow(a))}</div>${goal}`;
}
function promptHTML(a) {
  const list = PROMPTS[a.who], q = list[(dayIndex(list.length) + a.pickups) % list.length];
  return `<div class="s-prompt"><p class="s-cap">${a.who === 'me' ? 'Instead, try this' : 'Instead, try asking'}</p><p class="s-q">${esc(q)}</p></div>`;
}
function summaryHTML(a) {
  if (a.presentMs < MIN) {
    return '<h2 class="s-title">That was a short one.</h2><p class="s-body">Sessions under a minute aren\'t saved. Try again once you\'re settled in.</p><div class="s-actions"><button class="btn primary" type="button" data-act="discard">Close</button></div>';
  }
  const me = a.who === 'me', lines = [];
  if (a.caught) lines.push(`You caught ${plural(a.caught, 'reach', 'reaches')}.`);
  if (a.slips) lines.push(`The feed got you ${times(a.slips)}.`);
  return `<p class="s-cap">Phone-down time</p><div class="timer result">${esc(dur(a.presentMs))}</div>`
    + (lines.length ? `<p class="s-body">${lines.join(' ')}</p>` : '')
    + `<p class="s-q" id="feelQ">${me ? 'How present did you feel?' : 'How connected did you feel?'}</p>`
    + `<div class="feel" role="group" aria-labelledby="feelQ">${FEEL.map((f, i) => `<button class="chip" type="button" data-feel="${i + 1}">${f}</button>`).join('')}</div>`
    + '<div class="s-actions"><button class="btn ghost" type="button" data-act="save">Save without answering</button></div>';
}
function renderSession() {
  const a = db.active;
  if (!a) return;
  $('#sWith').textContent = a.who === 'me' ? 'Time for yourself' : `With ${WHO[a.who].with}`;
  const end = $('#sEnd');
  end.textContent = a.start ? 'End' : 'Cancel';
  end.hidden = a.state === 'summary';
  const resume = RT.needPerm && a.mode === 'sensor' ? '<button class="link" type="button" data-act="resume">Turn flip detection back on</button>' : '';
  let h = '';
  switch (a.state) {
    case 'probe': h = `${FLIPPER}<p class="s-body">Getting ready…</p>`; break;
    case 'flip':
      h = a.mode === 'sensor'
        ? `${FLIPPER}<h2 class="s-title">Turn your phone <span class="nw">face-down</span>.</h2><p class="s-body">Your time starts when the screen touches the table.</p><div class="s-actions"><button class="btn ghost" type="button" data-act="manual">Start without flipping</button></div>`
        : `${FLIPPER}<h2 class="s-title">Put your phone down.</h2><p class="s-body">${esc(a.why)}</p><div class="s-actions"><button class="btn primary" type="button" data-act="manual">Start</button></div>`;
      break;
    case 'down': case 'locked':
      h = `${timerHTML(a)}<p class="s-body">${a.who === 'me' ? 'Phone face-down. Enjoy the quiet.' : 'Phone face-down. Enjoy the room.'}</p><button class="link" type="button" data-act="reach">I picked it up</button>${resume}`;
      break;
    case 'manual':
      h = `${timerHTML(a)}<div class="s-actions"><button class="btn ghost" type="button" data-act="reach">I'm reaching for it</button></div>`;
      break;
    case 'up':
      h = `<h2 class="s-title">You picked it up.</h2><p class="s-body">Take one slow breath. Is this for something, or is it the reach?</p>${promptHTML(a)}`
        + '<div class="s-actions"><button class="btn primary" type="button" data-act="putback">It\'s the reach. Putting it back.</button><button class="btn ghost" type="button" data-act="grace">I need it for 2 minutes</button></div>' + resume;
      break;
    case 'flipback':
      h = `${FLIPPER}<h2 class="s-title">Turn it <span class="nw">face-down</span> again.</h2><p class="s-body">Your time picks up where it left off.</p>${resume}`;
      break;
    case 'grace': {
      const left = a.graceEnd - Date.now();
      h = `<p class="s-cap">Phone time left</p><div class="timer" id="sGrace">${clock(left)}</div><p class="s-body">${left > 0 ? 'Do the thing, then put it back down.' : "Time's up. Back to the room?"}</p>`
        + '<div class="s-actions"><button class="btn primary" type="button" data-act="back">Done, putting it down</button></div>';
      break;
    }
    case 'returned': {
      const away = a.awayMs < MIN ? 'under a minute' : dur(a.awayMs);
      h = a.awayFrom === 'manual'
        ? `<h2 class="s-title">Welcome back.</h2><p class="s-body">Landscape was closed for ${away}.</p><p class="s-q">Was your phone down the whole time?</p><div class="s-actions"><button class="btn primary" type="button" data-act="present">Yes, it was down</button><button class="btn ghost" type="button" data-act="slip">No, a feed pulled me in</button></div>`
        : `<h2 class="s-title">Welcome back.</h2><p class="s-body">You were away for ${away}.</p><p class="s-q">Did a feed pull you in?</p><div class="s-actions"><button class="btn ghost" type="button" data-act="slip">Yes, it did</button><button class="btn primary" type="button" data-act="noslip">No, it was something else</button></div>`;
      break;
    }
    case 'summary': h = summaryHTML(a); break;
    default: h = '';
  }
  $('#sStage').innerHTML = h;
  paintClock();
}
function paintClock() {
  const a = db.active;
  if (!a) return;
  const t = $('#sTimer');
  if (t) t.textContent = clock(presentNow(a));
  const moon = $('#sMoon');
  if (moon && RT.sky) {
    const p = Math.min(1, presentNow(a) / ((a.goalMin || 60) * MIN));
    const x = RT.sky.W * (0.12 + 0.76 * p), y = RT.sky.H * (0.19 - 0.1 * Math.sin(Math.PI * p));
    moon.setAttribute('transform', `translate(${f1(x)} ${f1(y)})`);
  }
}
function tick() {
  const a = db.active;
  if (!a) { stopTick(); return; }
  const now = Date.now();
  if (a.state === 'grace') {
    const g = $('#sGrace');
    if (g) g.textContent = clock(a.graceEnd - now);
    if (now >= a.graceEnd && !a.graceRang) { a.graceRang = true; save(); cue('soft'); renderSession(); }
  }
  if (a.goalMin && !a.goalHit && a.start && a.state !== 'summary' && presentNow(a) >= a.goalMin * MIN) {
    a.goalHit = true; save(); cue('goal'); renderSession();
  }
  paintClock();
}
function startTick() { stopTick(); RT.tick = setInterval(tick, 1000); }
function stopTick() { clearInterval(RT.tick); RT.tick = 0; }

/* ---------- the pause ---------- */
const P = { step: 'breathe', around: null, need: null, n: 0, up: false, limit: 10, timers: [] };
function later(ms, fn) { P.timers.push(setTimeout(fn, ms)); }
function clearP() { P.timers.forEach(t => clearTimeout(t)); P.timers = []; }
function openPause() {
  clearP();
  Object.assign(P, { step: 'breathe', around: null, need: null, n: 0, up: false, limit: 10 });
  openOverlay($('#pause'));
  goP('breathe');
}
function closePause() { clearP(); closeOverlay($('#pause')); if (isShown('#view-home')) renderHome(); }
function drawBreath() {
  if (!isShown('#pause') || P.step !== 'breathe') return;
  const svg = $('#breathScape');
  drawScape(svg, {
    seed: 17, sunX: 0.5, sunY: 0.66, bare: true,
    sun: (x, y, r, id) => `<g id="breathSun"><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * 3.2)}" fill="url(#${id}-g)"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * 1.15)}" fill="var(--sun)"/></g>`,
  });
  const g = $('#breathSun');
  if (!g) return;
  g.style.setProperty('--rise', `${-(svg.getBoundingClientRect().height * 0.4).toFixed(1)}px`);
  if (P.up) { g.style.transitionDuration = '0s'; g.classList.add('up'); }
}
function breathe() {
  P.n++;
  if (P.n > 3) { goP('who'); return; }
  if (P.n === 2) $('#breathSkip').hidden = false;
  $('#breathOf').textContent = `Breath ${P.n} of 3`;
  breathPhase(true, 4, () => breathPhase(false, 6, breathe));
}
function breathPhase(inhale, secs, done) {
  const g = $('#breathSun');
  if (g) {
    g.getBoundingClientRect();
    g.style.transitionDuration = `${secs}s`;
    g.classList.toggle('up', inhale);
  }
  P.up = inhale;
  $('#breathLabel').textContent = inhale ? 'Breathe in' : 'Breathe out';
  let left = secs;
  $('#breathCount').textContent = left;
  const step = () => { left--; if (left > 0) { $('#breathCount').textContent = left; later(1000, step); } else done(); };
  later(1000, step);
}
function goP(step) {
  P.step = step;
  $$('#pause .p-step').forEach(s => { s.hidden = s.dataset.step !== step; });
  if (step === 'breathe') { P.n = 0; P.up = false; $('#breathSkip').hidden = true; drawBreath(); breathe(); }
  if (step === 'who') {
    const opts = [['nobody', 'Nobody']].concat(Object.entries(WHO).filter(([k]) => k !== 'me').map(([k, v]) => [k, v.label]));
    $('#aroundChips').innerHTML = opts.map(([k, l]) => `<button class="chip" type="button" data-around="${k}">${esc(l)}</button>`).join('');
  }
  if (step === 'need') $('#needChoices').innerHTML = NEEDS.map(([k, l]) => `<button class="choice" type="button" data-need="${k}">${esc(l)}</button>`).join('');
  if (step === 'idea') renderIdea();
  if (step === 'limit') renderLimit();
  if (step === 'done') {
    const n = weekStats().caught;
    $('#doneText').textContent = n <= 1 ? "That's your first reach caught this week." : `That's ${n} reaches caught this week.`;
  }
  if (step !== 'breathe') { const f = $(`#pause .p-step[data-step="${step}"] button`); if (f) f.focus({ preventScroll: true }); }
}
function renderIdea() {
  const someone = P.around && P.around !== 'nobody';
  const q = someone ? pick(PROMPTS[P.around]) : '';
  let title, body;
  switch (P.need) {
    case 'connection':
      if (someone) { title = "They're right here."; body = `Try asking: ${q}`; }
      else { title = 'Reach a real person.'; body = "Send a voice note to someone you miss, or call them. It takes a minute, and it's actually them."; }
      break;
    case 'break':
      if (someone) { title = 'Take the break together.'; body = 'Make two cups of tea, or step outside for five minutes. A shared break is still a break.'; }
      else { title = 'Give your eyes the break.'; body = 'Stand up, stretch, and look at something far away for thirty seconds. Then decide.'; }
      break;
    case 'feeling':
      title = 'Name it first.';
      body = `What is the feeling, in one word? Naming a feeling often takes a little of its edge off.${someone ? ' If it feels right, tell the person next to you.' : " If it's heavy, text someone you trust."}`;
      break;
    case 'fun':
      if (someone) { title = 'Make it shared.'; body = "If you're going to watch, watch together: something on a bigger screen, side by side."; }
      else { title = 'Fair enough. Choose your limit.'; body = 'A chosen ten minutes feels very different from a lost hour. Pick it now, before you start.'; }
      break;
    default:
      title = "That's the reach, not a need.";
      body = `Urges rise, peak and pass. Put the phone down and look up for ten seconds.${someone ? ` Then try asking: ${q}` : ''}`;
  }
  $('#ideaTitle').textContent = title;
  $('#ideaBody').textContent = body;
  const acts = [];
  if (someone) acts.push('<button class="btn primary" type="button" data-pa="session">Start phone-down time</button>', '<button class="btn ghost" type="button" data-pa="resist">I\'ll do that</button>');
  else if (P.need === 'fun') acts.push('<button class="btn primary" type="button" data-pa="limit">Choose a limit</button>', '<button class="btn ghost" type="button" data-pa="resist">I\'ll skip it</button>');
  else acts.push('<button class="btn primary" type="button" data-pa="resist">I\'ll do that</button>');
  if (!(P.need === 'fun' && !someone)) acts.push('<button class="link" type="button" data-pa="limit">Watch anyway, on purpose</button>');
  $('#ideaActions').innerHTML = acts.join('');
}
function renderLimit() {
  $('#limitChips').innerHTML = [5, 10, 15, 20].map(m => `<button class="chip" type="button" data-limit="${m}" aria-pressed="${m === P.limit}">${m} min</button>`).join('');
  $('#limitGo').textContent = `Watch for ${P.limit} minutes`;
  $('#limitNote').textContent = canNudge() && Notification.permission !== 'denied'
    ? "Pick it now, before you start. Landscape will send a notification when it's up."
    : 'Pick it now, before you start.';
}

/* ---------- time's-up notifications ----------
   The app subscribes to Web Push and asks the Landscape Worker (src/index.js) to ring this phone when
   the limit ends. Only the push address and the time are sent; the service worker writes the text. */
const NUDGE_TEXT = {
  pending: 'Setting your reminder…',
  ok: "You'll get a notification when they're up. Afterwards, come back here and Landscape will ask how it went.",
  denied: "Notifications are off, so there's no reminder this time. When you come back, Landscape will ask how it went.",
  error: "Couldn't set a reminder just now. When you come back, Landscape will ask how it went.",
  unsupported: "When you come back to Landscape, it'll ask how it went.",
};
const NOTE_KEY = 'ls-watch-note';
const canNudge = () => !embedded && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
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
async function scheduleNudge(limitMin, id) {
  if (!canNudge()) return 'unsupported';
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
    try {
      const c = await caches.open('ls-state');
      await c.put(new URL(NOTE_KEY, location.href), new Response(JSON.stringify({ limitMin, id }), { headers: { 'content-type': 'application/json' } }));
    } catch (e) { /* the notification falls back to generic text */ }
    const r = await fetch('api/remind', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, at: Date.now() + limitMin * MIN, endpoint: sub.endpoint }),
    });
    return r.ok ? 'ok' : 'error';
  } catch (e) { return 'error'; }
}
async function cancelNudge(id) {
  if (!canNudge()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (!sub) return;
    await fetch('api/cancel', {
      method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ id, endpoint: sub.endpoint }),
    });
  } catch (e) { /* the reminder may already have rung */ }
}
function logPause(outcome, extra) {
  const p = Object.assign({ id: uid(), at: Date.now(), around: P.around, need: P.need, outcome }, extra || {});
  db.pauses.push(p); save();
  return p.id;
}
function onPauseClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'pClose' || b.hasAttribute('data-close')) { closePause(); return; }
  if (b.id === 'breathSkip') { clearP(); goP('who'); return; }
  if (b.dataset.around) { P.around = b.dataset.around; goP('need'); return; }
  if (b.dataset.need) { P.need = b.dataset.need; goP('idea'); return; }
  if (b.dataset.limit) { P.limit = +b.dataset.limit; renderLimit(); return; }
  if (b.id === 'limitGo') {
    const id = logPause('watch', { limitMin: P.limit });
    db.watch = { id, limitMin: P.limit, chosenAt: Date.now(), leftAt: 0 };
    save();
    $('#goingTitle').textContent = `Enjoy your ${P.limit} minutes.`;
    $('#goingBody').textContent = canNudge() ? NUDGE_TEXT.pending : NUDGE_TEXT.unsupported;
    goP('going');
    if (canNudge()) {
      scheduleNudge(P.limit, id).then(result => {
        $('#goingBody').textContent = NUDGE_TEXT[result] || NUDGE_TEXT.error;
        if (result === 'ok' && db.watch && db.watch.id === id) { db.watch.nudge = true; save(); }
      });
    }
    return;
  }
  const pa = b.dataset.pa;
  if (pa === 'resist') { logPause('resisted'); goP('done'); }
  else if (pa === 'limit') goP('limit');
  else if (pa === 'session') {
    logPause('resisted');
    db.lastWith = P.around; save();
    clearP(); closeOverlay($('#pause'));
    renderHome();
    beginSession();
  }
}
function checkWatch() {
  const w = db.watch;
  if (!w) return;
  const now = Date.now();
  if (now - w.chosenAt > 6 * 60 * MIN) { db.watch = null; save(); return; }
  if (!w.leftAt) return;
  const away = now - w.leftAt;
  if (away < 20000) { w.leftAt = 0; save(); return; }
  if (isShown('#pause')) closePause();
  if (w.nudge) cancelNudge(w.id);      // back before the limit: no need to ring any more
  const m = mins(away);
  ask(`<h2 class="title">Welcome back.</h2><p class="muted">You planned ${w.limitMin} minutes and were away for about ${m < 1 ? 'a minute' : esc(dur(away))}.</p><p class="ask-q">How was it?</p>`
    + '<div class="col"><button class="btn ghost" type="button" data-a="3">Worth it</button><button class="btn ghost" type="button" data-a="2">It was fine</button><button class="btn ghost" type="button" data-a="1">Wish I\'d stopped sooner</button></div>', v => {
    const p = db.pauses.find(x => x.id === w.id);
    if (p) { p.actualMin = Math.max(1, m); p.verdict = v ? +v : null; }
    db.watch = null; save();
    if (v) toast(v === '1' ? 'Noted. A shorter limit next time might help.' : 'Noted. Thanks for checking in.');
    if (isShown('#view-journey')) renderJourney();
  });
}

/* ---------- first run ---------- */
let ob = 0;
function openOnboarding() { ob = 0; openOverlay($('#onboard')); showOb(); }
function showOb() {
  $$('#onboard .ob-step').forEach(s => { s.hidden = +s.dataset.ob !== ob; });
  $$('#onboard .dots i').forEach((d, i) => d.classList.toggle('on', i === ob));
  $('#obNext').textContent = ob === 2 ? 'Get started' : 'Next';
  $('#obBack').hidden = ob === 0;
  if (ob === 0) drawOnboard();
}
function finishOnboarding() { db.onboarded = true; save(); closeOverlay($('#onboard')); renderHome(); }

/* ---------- settings and data ---------- */
function openSettings() {
  $('#nameInput').value = db.name;
  pressed('#openSeg', 'open', db.settings.openTo);
  pressed('#lookSeg', 'look', db.settings.look);
  $('#soundToggle').checked = db.settings.sound;
  $('#hapticToggle').checked = db.settings.haptics;
  $('#hapticRow').hidden = !('vibrate' in navigator);
  renderInstallSet();
  $('#version').textContent = `Landscape ${VERSION}`;
  $('#settings').showModal();
}
function exportData() {
  if (embedded) { toast('Backups download from the installed app, not from this preview.'); return; }
  const body = JSON.stringify({ app: 'landscape', version: VERSION, exported: new Date().toISOString(), data: Object.assign({}, db, { active: null }) }, null, 2);
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `landscape-backup-${localDate()}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Backup downloaded.');
}
async function importData(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try {
    const j = JSON.parse(await file.text());
    data = j && j.app === 'landscape' ? j.data : j;
    if (!data || !Array.isArray(data.sessions)) throw new Error('shape');
  } catch (err) { toast("That file isn't a Landscape backup."); return; }
  ask(`<h2 class="title">Restore this backup?</h2><p class="muted">It has ${plural(data.sessions.length, 'session', 'sessions')}. It will replace everything currently on this phone.</p><div class="row"><button class="btn ghost" type="button" data-a="no">Cancel</button><button class="btn primary" type="button" data-a="yes">Restore</button></div>`, v => {
    if (v !== 'yes') return;
    db = clean(data); db.active = null; db.onboarded = true; save();
    $('#settings').close(); applyTheme(); showTab('home');
    toast('Backup restored.');
  });
}
function confirmErase() {
  ask('<h2 class="title">Erase everything?</h2><p class="muted">This removes every session, pause and setting from this phone. It can\'t be undone.</p><div class="row"><button class="btn ghost" type="button" data-a="no">Keep it</button><button class="btn primary" type="button" data-a="yes">Erase</button></div>', v => {
    if (v !== 'yes') return;
    db = fresh(); db.onboarded = true; save();
    $('#settings').close(); applyTheme(); showTab('home');
    toast('Everything was erased.');
  });
}
function loadSample() {
  const r = rng(99), now = Date.now(), today = dayStart(now);
  const whos = ['partner', 'kids', 'partner', 'friends', 'family', 'partner', 'me'];
  const ss = [], ps = [];
  for (let i = -6; i <= 0; i++) {
    const day = shiftDays(today, i), count = i === 0 ? 1 : 1 + Math.floor(r() * 2);
    for (let k = 0; k < count; k++) {
      let start = day + (k ? 12.5 : 19) * 60 * MIN + Math.floor(r() * 50) * MIN, m = 14 + Math.floor(r() * 70);
      if (i === 0) { start = now - 100 * MIN; m = 38; if (start < day) continue; }
      if (start + m * MIN > now) continue;
      ss.push({ id: uid(), who: whos[Math.floor(r() * whos.length)], start, end: start + (m + 4) * MIN, presentMs: m * MIN, caught: Math.floor(r() * 3), pickups: 0, slips: r() < 0.2 ? 1 : 0, goalMin: 0, feeling: 2 + Math.floor(r() * 3), mode: 'sensor', sample: true });
    }
    const at = day + 14 * 60 * MIN;
    if (at < now) ps.push({ id: uid(), at, around: 'nobody', need: 'habit', outcome: 'resisted', sample: true });
  }
  [[-5, 10, 9, 3], [-3, 15, 22, 1], [-1, 10, 8, 2]].forEach(([d, lim, actual, v]) => {
    ps.push({ id: uid(), at: shiftDays(today, d) + 21 * 60 * MIN, around: 'nobody', need: 'fun', outcome: 'watch', limitMin: lim, actualMin: actual, verdict: v, sample: true });
  });
  clearSample();
  db.sessions = db.sessions.concat(ss);
  db.pauses = db.pauses.concat(ps);
  save();
}
function clearSample() { db.sessions = db.sessions.filter(s => !s.sample); db.pauses = db.pauses.filter(p => !p.sample); save(); }
function showSample() {
  loadSample();
  if ($('#settings').open) $('#settings').close();
  showTab('journey');
  toast('Loaded a sample week. You can clear it here.');
}

/* ---------- leaving and coming back ---------- */
function onHidden() {
  sessionHidden();
  if (db.watch && !db.watch.leftAt) { db.watch.leftAt = Date.now(); save(); }
}
function onVisible() {
  applyTheme();
  if (db.active && isShown('#session')) sessionVisible();
  checkWatch();
  if (isShown('#view-home')) renderHome();
  if (isShown('#view-journey')) renderJourney();
}

/* ---------- offline support ---------- */
function registerSW() {
  if (!('serviceWorker' in navigator) || embedded || location.protocol === 'file:') return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => toast('A new version of Landscape is ready.', { label: 'Update', run: () => w.postMessage('skipWaiting') });
    if (reg.waiting && had) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || reloading) return; reloading = true; location.reload(); });
}

/* ---------- wiring ---------- */
function bind() {
  $$('.tab[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#tabPause').addEventListener('click', openPause);
  $('#pullBtn').addEventListener('click', openPause);
  $('#startBtn').addEventListener('click', beginSession);
  $('#whoChips').addEventListener('click', e => {
    const b = e.target.closest('[data-who]');
    if (!b) return;
    db.lastWith = b.dataset.who; save();
    pressed('#whoChips', 'who', db.lastWith);
    promptIdx = -1; renderPrompt();
  });
  $('#goalChips').addEventListener('click', e => {
    const b = e.target.closest('[data-goal]');
    if (!b) return;
    db.lastGoal = +b.dataset.goal; save();
    pressed('#goalChips', 'goal', db.lastGoal);
  });
  $('#promptNext').addEventListener('click', () => renderPrompt(true));
  $('#openSettings').addEventListener('click', openSettings);
  $('#sampleBtn').addEventListener('click', showSample);
  $('#installBtn').addEventListener('click', promptInstall);
  $('#installBtn2').addEventListener('click', promptInstall);
  $('#installLater').addEventListener('click', () => { db.hideInstall = true; save(); renderInstall(); });

  $('#dayBtns').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) selectDay(+b.dataset.day); });
  $('#weekSvg').addEventListener('pointerdown', pickDayAt);
  $('#weekSvg').addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pickDayAt(e); });
  $('#clearSample').addEventListener('click', () => { clearSample(); renderJourney(); toast('Sample week cleared.'); });

  $('#sEnd').addEventListener('click', endSession);
  $('#sStage').addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-feel]');
    if (!b) return;
    if (b.dataset.feel) saveSession(+b.dataset.feel); else act(b.dataset.act);
  });

  $('#pause').addEventListener('click', onPauseClick);

  $('#obNext').addEventListener('click', () => { if (ob < 2) { ob++; showOb(); } else finishOnboarding(); });
  $('#obBack').addEventListener('click', () => { if (ob > 0) { ob--; showOb(); } });

  const settings = $('#settings');
  $('#closeSettings').addEventListener('click', () => settings.close());
  settings.addEventListener('click', e => { if (e.target === settings) settings.close(); });
  $('#nameInput').addEventListener('input', e => { db.name = e.target.value.trim().slice(0, 40); save(); renderGreeting(); });
  $('#openSeg').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (!b) return; db.settings.openTo = b.dataset.open; save(); pressed('#openSeg', 'open', db.settings.openTo); });
  $('#lookSeg').addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (!b) return; db.settings.look = b.dataset.look; save(); pressed('#lookSeg', 'look', db.settings.look); applyTheme(); });
  $('#soundToggle').addEventListener('change', e => { db.settings.sound = e.target.checked; save(); if (e.target.checked) { unlockAudio(); chime('soft'); } });
  $('#hapticToggle').addEventListener('change', e => { db.settings.haptics = e.target.checked; save(); buzz(25); });
  $('#exportBtn').addEventListener('click', exportData);
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', importData);
  $('#sampleBtn2').addEventListener('click', showSample);
  $('#eraseBtn').addEventListener('click', confirmErase);
  $('#copyEmail').addEventListener('click', async e => {
    const btn = e.currentTarget;
    try { await navigator.clipboard.writeText($('#contactLink').textContent.trim()); btn.textContent = 'Copied'; }
    catch (err) { btn.textContent = 'Press and hold the address to copy it'; }
    setTimeout(() => { btn.textContent = 'Copy'; }, 2500);
  });

  const askD = $('#ask');
  askD.addEventListener('click', e => {
    if (e.target === askD) { dismissAsk(); return; }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const fn = askD._pick;
    askD._pick = null;
    askD.close();
    if (fn) fn(b.dataset.a);
  });
  askD.addEventListener('cancel', e => { e.preventDefault(); dismissAsk(); });

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isShown('#pause')) closePause(); });
  document.addEventListener('visibilitychange', () => (document.hidden ? onHidden() : onVisible()));
  addEventListener('pageshow', e => { if (e.persisted) onVisible(); });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderInstall(); renderInstallSet(); });
  addEventListener('appinstalled', () => { installEvt = null; renderInstall(); toast('Installed. Landscape is on your home screen.'); });

  const ro = new ResizeObserver(entries => {
    for (const en of entries) {
      const id = en.target.id;
      if (id === 'homeScape') drawHero();
      else if (id === 'weekSvg') drawWeek();
      else if (id === 'learnScape') drawLearn();
      else if (id === 'sessionSky') drawSessionSky();
      else if (id === 'breathScape') drawBreath();
      else if (id === 'obScape') drawOnboard();
    }
  });
  ['#homeScape', '#weekSvg', '#learnScape', '#sessionSky', '#breathScape', '#obScape'].forEach(s => ro.observe($(s)));
}

function init() {
  applyTheme();
  setInterval(applyTheme, 60000);
  bind();
  if (params.has('demo') && !db.sessions.some(s => s.sample)) loadSample();
  showTab('home');
  if (!db.onboarded) openOnboarding();
  else if (db.active) resumeSession();
  else if (params.get('action') === 'pause' || db.settings.openTo === 'pause') openPause();
  checkWatch();
  registerSW();
  if (!embedded && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
init();
}
