import { VERSION, BEATS, BEAT_LEVELS, TIMES, START_MINUTES, SOUNDS, VOICES, THEMES, MAX_PRACTICES, MAX_TRACK_MINUTES } from './config.js';
import * as store from './store.js';
import { prepare, begin, listen, trySound, tryVoice, unlock, stop, player, sounding, minutesOf } from './audio.js';

const $ = (id) => document.getElementById(id), stage = $('stage'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const iPhone = /iPhone|iPod|iPad/.test(navigator.userAgent), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ACTIVE = 'be-well-active', COUNTS_AFTER = 60;  // seconds
let minutes = START_MINUTES, month = 0, day = store.dayKey(new Date()), tracks = [], editing = null, set = null;

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k in e && k !== 'style') e[k] = v; else e.setAttribute(k, v);
  e.append(...kids); return e;
}
let toastTimer;
function say(text) { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 5000); }
function change(more) { Object.assign(set, more); store.save(); }

// ---- screens ----
const screen = () => stage.dataset.screen;
function go(to) {
  editing = null;
  if (!sit && (listening || screen() === 'start')) { listening = false; stop(); }
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (to === 'cal' && screen() !== 'setup' && screen() !== 'settings') { month = 0; day = store.dayKey(new Date()); }
  stage.dataset.screen = document.documentElement.dataset.screen = to;
  ({ cal: drawCalendar, setup: drawSetup, settings: drawSettings, music: drawTracks, tone: drawTone, start: mixSoon })[to]?.();
}
// The design is 390 by 844. A Safari tab is shorter than that, so it shrinks to fit.
function fit() {
  const { clientWidth: w, clientHeight: h } = document.body;
  stage.style.setProperty('--s', Math.min(w / 390, h / 844).toFixed(4));
  document.documentElement.classList.toggle('below-status', installed && parseFloat(getComputedStyle($('inset')).paddingTop) === 0);
}

// ---- pickers ----
// Shift that puts the ink of a number, not its spacing box, on the center line. Values are each digit's edges in the font.
const BIG = { w: [587, 543, 580, 584, 575, 564, 586, 611, 614, 586], l: [46, 84, 52, 47, 31, 43, 43, 55, 50, 36], r: [542, 476, 534, 535, 554, 521, 544, 554, 565, 538] };
const SMALL = { w: Array(10).fill(600), l: [48, 110, 63, 49, 41, 75, 58, 54, 44, 47], r: [552, 538, 551, 534, 577, 557, 553, 542, 556, 542] };
function ink(n, f) { const s = String(n); let x = 0; for (let i = 0; i < s.length - 1; i++) x += f.w[+s[i]]; return (f.l[+s[0]] + x + f.r[+s[s.length - 1]]) / 2000; }

// Touch uses the browser's own scrolling, so it has the phone's normal glide. A mouse can also drag.
function wheel(e, vertical, look, onMove, onRest, onTap) {
  const step = 130, axis = vertical ? 'scrollTop' : 'scrollLeft', side = vertical ? 'top' : 'left', items = [...e.children];
  let idle, from = null, moved = 0, goal = null, still = true;
  const near = () => Math.max(0, Math.min(items.length - 1, Math.round(e[axis] / step)));
  const paint = (busy) => items.forEach((x, i) => { const [t, o] = look(i - e[axis] / step, busy); x.style.setProperty('--t', t); x.style.setProperty('--o', o); });
  const rest = () => { still = true; goal = null; paint(false); onRest(near()); };
  const to = (i, now) => { goal = Math.max(0, Math.min(items.length - 1, i)); if (goal === near() && still) { goal = null; return; } e.scrollTo({ [side]: goal * step, behavior: now || calm.matches ? 'auto' : 'smooth' }); };
  e.addEventListener('scroll', () => { still = false; paint(true); onMove(); clearTimeout(idle); idle = setTimeout(rest, 300); });
  e.addEventListener('pointerdown', (v) => { moved = 0; goal = null; if (v.pointerType === 'mouse') { from = { at: vertical ? v.clientY : v.clientX, pos: e[axis] }; e.style.scrollSnapType = 'none'; } });
  addEventListener('pointermove', (v) => { if (!from) return; const by = (vertical ? v.clientY : v.clientX) - from.at; moved = Math.max(moved, Math.abs(by)); e[axis] = from.pos - by * 1.4; });
  addEventListener('pointerup', () => { if (!from) return; from = null; if (moved > 6) e.scrollTo({ [side]: near() * step, behavior: 'smooth' }); setTimeout(() => { e.style.scrollSnapType = ''; }, 400); });
  if (!vertical) {
    e.addEventListener('click', (v) => { if (moved > 6) return; const i = items.findIndex((x) => x.contains(v.target)); if (i >= 0) { if (i === near() && still) onTap(); else to(i); } });
    let hold = 0;
    e.addEventListener('wheel', (v) => { if (Math.abs(v.deltaY) <= Math.abs(v.deltaX)) return; v.preventDefault(); if (v.timeStamp - hold < 260) return; hold = v.timeStamp; to(near() + Math.sign(v.deltaY)); }, { passive: false });
  }
  e.addEventListener('keydown', (v) => { const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[v.key]; if (by) { v.preventDefault(); to((goal ?? near()) + by); } });
  paint(false);
  return {
    set: (i) => { goal = null; e.scrollTo({ [side]: i * step, behavior: 'auto' }); paint(false); },
    step: (by) => to((goal ?? near()) + by),
    get: () => goal ?? near(),
  };
}
let timeWheel, soundWheel, voiceWheel;
const byId = (list, id) => Math.max(0, list.findIndex((x) => x.id === id));
function makeWheels() {
  $('time').append(...TIMES.map((n) => { const i = el('i', {}, String(n)); i.style.left = (0.5 * String(n).split('').reduce((a, c) => a + BIG.w[+c], 0) / 1000 - ink(n, BIG)).toFixed(3) + 'em'; return el('div', { 'data-i': '' }, el('span', {}, i)); }));
  for (const [id, list] of [['sound', SOUNDS], ['voice', VOICES]]) $(id).append(...list.map((x) => el('div', { 'data-i': '' }, el('span', {}, ...x.name.split(/(?=\()/).map((t, i) => i ? el('small', {}, t) : t)))));
  timeWheel = wheel($('time'), true,
    (d, busy) => { const a = Math.min(1.6, Math.abs(d)); return [`translateY(${(-d * 44).toFixed(1)}px) scale(${(1 - 0.5 * Math.min(1, a)).toFixed(3)})`, busy ? Math.max(0, 1 - 0.62 * a).toFixed(2) : a < 0.5 ? 1 : 0]; },
    () => { $('unit').style.opacity = 0; }, (i) => { $('unit').style.opacity = 1; minutes = TIMES[i]; drawPlan(); mixSoon(); });
  const side = (d) => { const a = Math.min(1, Math.abs(d)); return [`scale(${(1 - 0.16 * a).toFixed(3)})`, (1 - 0.32 * a).toFixed(2)]; };
  soundWheel = wheel($('sound'), false, side, () => {}, (i) => { if (set.sound !== SOUNDS[i].id) { change({ sound: SOUNDS[i].id }); drawPlan(); taste('sound'); } mixSoon(); }, () => taste('sound'));
  voiceWheel = wheel($('voice'), false, side, () => {}, (i) => { if (set.voice !== VOICES[i].id) { change({ voice: VOICES[i].id }); drawPlan(); taste('voice'); } mixSoon(); }, () => taste('voice'));
}
// Plays a sound or a voice as it is picked. The sound carries on until Begin or another screen, and voices say hello over it.
function taste(kind) {
  if (screen() !== 'start' || sit) return;
  (kind === 'sound' ? trySound : tryVoice)(choices()).catch(() => {});  // a missed sample is not worth a message
}
const trackNow = () => tracks.find((t) => t.id === set.track) || null;
function drawPlan() {
  const i = TIMES.indexOf(minutes), mine = set.sound === 'mine', t = trackNow();
  $('less').disabled = i === 0; $('more').disabled = i === TIMES.length - 1;
  $('time').setAttribute('aria-label', `Length, ${minutes} minutes. Scroll to change`);
  $('sound').setAttribute('aria-label', `Sound, ${SOUNDS[byId(SOUNDS, set.sound)].name}. Scroll to change`);
  $('voice').setAttribute('aria-label', `Voice, ${VOICES[byId(VOICES, set.voice)].name}. Scroll to change`);
  $('tones').hidden = set.sound === 'none' || !!SOUNDS[byId(SOUNDS, set.sound)].beat; $('sound-label').hidden = mine; $('track-label').hidden = !mine; $('track-label').textContent = t ? 'Track: ' + t.name : 'Add a track';
}
function plan() { minutes = START_MINUTES; timeWheel.set(TIMES.indexOf(minutes)); soundWheel.set(byId(SOUNDS, set.sound)); voiceWheel.set(byId(VOICES, set.voice)); drawPlan(); go('start'); unlock(); }

// ---- the sit ----
const choices = () => ({ minutes, sound: set.sound, track: trackNow()?.id || null, under: set.under, voice: set.voice, pause: set.pause, voiceLevel: set.voiceLevel, beatTrack: set.beatTrack, beatLevel: set.beatLevel });
let mixTimer, wakeLock = null, sit = null, hush;
function mixSoon() { clearTimeout(mixTimer); mixTimer = setTimeout(() => { if (screen() === 'start' && !sit && (set.sound !== 'mine' || trackNow())) prepare(choices()).catch(() => {}); }, 350); }

async function keepAwake() {
  if (!sit || !set.awake || wakeLock || document.hidden || !navigator.wakeLock) return;
  try {
    const w = await navigator.wakeLock.request('screen');
    if (!sit) { w.release(); return; }
    wakeLock = w; w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; });
  } catch (e) { /* low battery or not allowed: the sound carries on when the phone locks */ }
}
function letSleep() { const w = wakeLock; wakeLock = null; if (w) w.release().catch(() => {}); }

async function startSit() {
  minutes = TIMES[timeWheel.get()];
  const sound = SOUNDS[soundWheel.get()].id, voice = VOICES[voiceWheel.get()].id;
  if (sound !== set.sound || voice !== set.voice) change({ sound, voice });
  drawPlan();
  if (sound === 'mine' && !trackNow()) { go('music'); return; }
  const o = choices(), now = new Date();
  sit = { id: 's-' + now.getTime().toString(36), day: store.dayKey(now), started: now.toISOString(), minutes, sound: o.sound, voice: o.voice, seconds: 0 };
  noteProgress(); go('sit'); showEnding(false); keepAwake();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Be Well', artist: SOUNDS[byId(SOUNDS, o.sound)].name, artwork: [{ src: new URL('logo-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] });
    // No skipping from the lock screen: one bump would jump past the check-in.
    for (const a of ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) try { navigator.mediaSession.setActionHandler(a, null); } catch (e) { /* not offered here */ }
  }
  const mine = sit;
  try { await begin(o, () => paused()); }
  catch (e) {
    if (sit !== mine) return;
    sit = null; forget(); stop(); letSleep(); go('start');
    say(o.sound === 'mine' ? 'That track could not be played. Try another one.' : 'The sound could not be loaded. Connect once so the app can save it, then try again.');
  }
}
// The sit in progress is written down as it goes, so a closed app or a flat battery doesn't lose it.
function noteProgress() { try { localStorage.setItem(ACTIVE, JSON.stringify(sit)); } catch (e) { /* the sit still plays */ } }
function forget() { try { localStorage.removeItem(ACTIVE); } catch (e) { /* nothing kept */ } }
function record(s, finished) {
  store.doc.sits.push({ ...s, finished });
  return store.mark(store.MEDITATE, s.day, true);
}
function recover() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(ACTIVE)); } catch (e) { /* none */ }
  if (s && s.day && s.seconds >= COUNTS_AFTER && !store.doc.sits.some((x) => x.id === s.id)) record(s, s.seconds >= s.minutes * 60 - 15);
  forget();
}
// Any sit of a minute or more fills the day. A shorter one was a false start.
function endSit(finished) {
  if (!sit) return;
  const s = sit; sit = null;
  if (finished) s.seconds = s.minutes * 60; else if (sounding()) s.seconds = Math.max(s.seconds, Math.floor(player.currentTime));
  stop(); letSleep(); forget(); showEnding(false);
  if (finished || s.seconds >= COUNTS_AFTER) { record(s, finished); go('cal'); if (s.day !== day) { day = s.day; drawCalendar(); } } else go('start');
}
function showEnding(on, held) {
  clearTimeout(hush);
  $('ending').classList.toggle('on', on); $('resume').hidden = !held; $('ending').inert = !on;
  $('paused').textContent = held ? 'Paused' : ''; $('paused').classList.toggle('on', !!held);
  if (on && !held) hush = setTimeout(() => showEnding(false), 5000);
}
function paused() { if (sit) showEnding(true, true); }
player.addEventListener('timeupdate', () => { if (sit && sounding() && player.currentTime - sit.seconds >= 5) { sit.seconds = Math.floor(player.currentTime); noteProgress(); } });
player.addEventListener('pause', () => { if (sit && sounding() && !player.ended && player.currentTime > 0) { sit.seconds = Math.floor(player.currentTime); noteProgress(); paused(); } });
player.addEventListener('playing', () => {
  if (!sit || !sounding()) return;
  // If the phone dropped the track during a call or another app, it starts again from the top. Go back to where the sit was.
  if (player.currentTime < sit.seconds - 10) player.currentTime = sit.seconds;
  showEnding(false);
});
player.addEventListener('ended', () => endSit(true));
$('wake').onclick = () => { if (player.paused && sounding()) paused(); else showEnding(!$('ending').classList.contains('on')); };
$('end').onclick = () => endSit(false);
$('resume').onclick = () => { player.play().catch(() => {}); keepAwake(); };

// ---- calendar ----
const NS = 'http://www.w3.org/2000/svg', RADII = [15.6, 18.4, 21.2, 24];
function shape(tag, props) { const e = document.createElementNS(NS, tag); for (const k in props) e.setAttribute(k, props[k]); return e; }
const color = (p) => `var(--c${p.slot % 4})`;
function drawCalendar() {
  const now = new Date(), today = store.dayKey(now), first = new Date(now.getFullYear(), now.getMonth() + month, 1), y = first.getFullYear(), m = first.getMonth();
  const list = store.practices(), cells = [];
  $('month').textContent = first.toLocaleDateString('en-US', y === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' });
  for (let i = 0; i < first.getDay(); i++) cells.push(el('div', { className: 'cell' }));
  for (let n = 1, len = new Date(y, m + 1, 0).getDate(); n <= len; n++) {
    const d = new Date(y, m, n), key = store.dayKey(d), later = key > today, med = store.done(store.MEDITATE, key), did = list.filter((p) => store.done(p.id, key));
    const s = shape('svg', { width: 52, height: 52, viewBox: '0 0 52 52', 'aria-hidden': 'true' });
    if (med) s.append(shape('circle', { cx: 26, cy: 26, r: 12.5, style: 'fill:var(--s0)' }));
    for (const p of did) if (p.shown) s.append(shape('circle', { cx: 26, cy: 26, r: RADII[p.slot % 4], fill: 'none', 'stroke-width': 1.9, style: 'stroke:' + color(p) }));
    const t = shape('text', { x: (26 - ink(n, SMALL) * 14).toFixed(2), y: 30.94 }); t.textContent = n; s.append(t);
    const b = el('button', { className: ['day', med && 'med', key === today && 'now', later && 'later'].filter(Boolean).join(' '), disabled: later, onclick: () => { day = key; drawCalendar(); },
      'aria-label': d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) + (med ? ', meditated' : '') + did.map((p) => ', ' + p.name).join(''), 'aria-pressed': key === day }, s);
    cells.push(el('div', { className: 'cell' }, b));
  }
  $('days').replaceChildren(...cells);
  const [dy, dm, dd] = day.split('-').map(Number);
  $('which').textContent = day === today ? 'Today' : new Date(dy, dm - 1, dd).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const chips = [{ id: store.MEDITATE, name: 'Meditate' }, ...list].map((p) => {
    const on = store.done(p.id, day);
    const b = el('button', { className: 'chip', 'aria-pressed': on, onclick: () => { store.mark(p.id, day, !on); drawCalendar(); $('chips').querySelector(`[data-id="${p.id}"]`)?.focus({ preventScroll: true }); }, 'data-id': p.id }, el('span'), p.name);
    b.style.setProperty('--c', p.slot === undefined ? 'var(--s0)' : color(p)); return b;
  });
  if (list.length < MAX_PRACTICES) { const add = el('button', { className: 'chip plus', 'aria-label': 'Add a practice', onclick: () => { go('setup'); editing = 'new'; drawSetup(); setTimeout(() => $('name')?.focus({ preventScroll: true }), 850); } }); add.append(plusIcon()); chips.push(add); }
  $('chips').replaceChildren(...chips);
}
function plusIcon() { const s = shape('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'aria-hidden': 'true' }); s.append(shape('path', { d: 'M3.5 10H16.5M10 3.5V16.5' })); return s; }

// ---- practices and theme ----
function useTheme(name) { document.documentElement.dataset.theme = name; $('theme').textContent = name; setTimeout(() => { document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--k0').trim(); }, 800); }
function turn(by) { const t = THEMES[(THEMES.indexOf(set.theme) + by + THEMES.length) % THEMES.length]; change({ theme: t }); useTheme(t); }
function nameForm(p) {
  const input = el('input', { type: 'text', id: 'name', maxLength: 18, placeholder: 'What is it?', 'aria-label': 'Name of the practice', value: p ? p.name : '', autocomplete: 'off', enterKeyHint: 'done' });
  const f = el('form', { onsubmit: (e) => {
    e.preventDefault(); if (!input.value.trim()) return;
    if (p ? !store.renamePractice(p.id, input.value) : store.addPractice(input.value, MAX_PRACTICES) !== 'ok') { say('That name is already on the list.'); return; }
    editing = null; input.blur(); drawSetup();
  } }, input, el('button', { type: 'submit', className: 'pill fill' }, p ? 'Save' : 'Add'));
  if (!p) return [f];
  return [f, el('button', { className: 'pill', style: 'margin:10px 0 6px', onclick: () => { store.removePractice(p.id); editing = null; drawSetup(); say('Removed. Its past days are kept, and adding the same name brings them back.'); } }, 'Remove')];
}
function drawSetup() {
  const list = store.practices(), out = [];
  $('on-calendar').style.visibility = list.length ? '' : 'hidden';
  for (const p of list) {
    if (editing === p.id) { out.push(...nameForm(p)); continue; }
    const s = shape('svg', { width: 52, height: 52, viewBox: '0 0 52 52', 'aria-hidden': 'true' });
    s.append(shape('circle', { cx: 26, cy: 26, r: 12.5, style: 'fill:var(--text)', opacity: 0.16 }), shape('circle', { cx: 26, cy: 26, r: RADII[p.slot % 4], fill: 'none', 'stroke-width': 1.9, style: 'stroke:' + color(p) }));
    const sw = el('button', { className: 'switch', role: 'switch', 'aria-checked': p.shown !== false, 'aria-label': p.name + ' on calendar', onclick: () => { p.shown = p.shown === false; store.save(); drawSetup(); } });
    sw.style.setProperty('--c', color(p));
    out.push(el('div', { className: 'row' }, s, el('button', { className: 'name', 'aria-label': 'Change ' + p.name, onclick: () => { editing = p.id; drawSetup(); } }, p.name), sw));
  }
  if (editing === 'new') out.push(...nameForm(null));
  else if (!editing && list.length < MAX_PRACTICES) out.push(el('button', { className: 'pill', style: 'margin-top:14px', onclick: () => { editing = 'new'; drawSetup(); $('name').focus({ preventScroll: true }); } }, 'Add a practice'));
  $('practices').replaceChildren(...out);
}

// ---- my music ----
async function readTracks() { try { tracks = await store.tracks(); } catch (e) { tracks = []; } }
function drawTracks() {
  $('tracks').replaceChildren(...tracks.map((t) => el('div', { className: 'row' },
    el('button', { className: 'name', style: 'gap:16px', 'aria-pressed': t.id === set.track, onclick: () => { change({ track: t.id }); drawTracks(); drawPlan(); } }, el('span', { className: 'pick' }), el('span', { style: 'overflow:hidden;text-overflow:ellipsis' }, t.name)),
    el('button', { className: 'pill', style: 'height:40px;padding:0 16px;font-size:15px', 'aria-label': 'Remove ' + t.name, onclick: async () => {
      try { await store.removeTrack(t.id); } catch (e) { say('That track could not be removed.'); return; }
      await readTracks(); if (set.track === t.id) change({ track: tracks[0]?.id || null }); drawTracks(); drawPlan();
    } }, 'Remove'))));
  $('under').setAttribute('aria-checked', !!set.under);
}
$('under').onclick = () => { change({ under: !set.under }); drawTracks(); };
$('file').onchange = async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  for (const f of files) {
    $('add-track').textContent = 'Adding…';
    try {
      const long = await minutesOf(f);
      if (!(long <= MAX_TRACK_MINUTES)) { say(`${f.name} is too long. Tracks can be up to ${MAX_TRACK_MINUTES} minutes, and they repeat for the whole sit.`); continue; }
      const id = await store.addTrack(f.name.replace(/\.[^.]+$/, ''), await f.arrayBuffer());
      await readTracks(); change({ track: id });
    } catch (err) { say(err && err.name === 'QuotaExceededError' ? 'There is no room left on the phone for that track.' : `${f.name} could not be read. MP3, M4A and WAV files work.`); }
  }
  $('add-track').textContent = 'Add a track'; drawTracks(); drawPlan();
};

// ---- settings ----
const PAUSES = [[3, '3 s'], [5, '5 s'], [8, '8 s'], [12, '12 s']], VOICE = [[0.7, 'Softer'], [1, 'Medium'], [1.35, 'Louder']];
function choose(title, key, options, redraw) {
  return [el('h2', { id: 'h-' + key }, title), el('div', { className: 'choice', role: 'radiogroup', 'aria-labelledby': 'h-' + key }, ...options.map(([v, name]) => el('button', { className: 'pill', role: 'radio', 'aria-checked': set[key] === v, onclick: () => { change({ [key]: v }); redraw(); if (listening) hear(); } }, name)))];
}
let offline = false, listening = false;
function hear() {
  listening = true; drawTone();
  const o = choices(); if (o.sound === 'mine' && !o.track) o.sound = 'low-chords';
  listen(o).catch(() => { listening = false; stop(); drawTone(); say('The sound could not be played.'); });
}
const USUAL = { beatTrack: 'steady-hum', beatLevel: 0.5 };
function drawTone() {
  const after = () => { drawTone(); if (listening) hear(); };
  $('tone').replaceChildren(
    ...choose('Beat underneath', 'beatTrack', BEATS.map((b) => [b.id, b.name]), drawTone), ...(set.beatTrack === 'none' ? [] : choose('How loud', 'beatLevel', BEAT_LEVELS, drawTone)),
    el('div', { className: 'choice', style: 'margin-top:22px' },
      el('button', { className: 'pill fill', style: 'min-width:120px', onclick: () => { if (listening) { listening = false; stop(); drawTone(); } else hear(); } }, listening ? 'Stop' : 'Listen'),
      el('button', { className: 'pill', onclick: () => { change(USUAL); after(); } }, 'Reset')),
    el('p', { style: 'margin-top:22px' }, 'Steady hum is 2 hertz, Low chords 3, and Ringing bowls 6. Use earbuds, one in each ear. The beat comes from the difference between them.'));
}
function drawSettings() {
  const file = el('input', { type: 'file', accept: '.json,application/json,text/plain', 'aria-label': 'Restore a backup', onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const ok = await store.restore(await f.text(), MAX_PRACTICES); set = store.doc.settings; useTheme(set.theme); drawSettings();
    say(ok ? 'Restored. Nothing already on this phone was removed.' : 'That file is not a Be Well backup.');
  } });
  $('settings').replaceChildren(
    ...choose('Voice level', 'voiceLevel', VOICE, drawSettings), ...choose('Pause between opening parts', 'pause', PAUSES, drawSettings),
    el('button', { className: 'row', role: 'switch', style: 'margin-top:20px', 'aria-checked': !!set.awake, onclick: () => { change({ awake: !set.awake }); drawSettings(); } }, el('span', { className: 'name' }, 'Keep the screen on'), el('span', { className: 'switch' })),
    el('h2', {}, 'Backup'),
    el('p', {}, 'Your records are only on this phone. Deleting Be Well from the Home Screen deletes them, so save a backup first. Your own music is not included.'),
    el('div', { className: 'choice' }, el('button', { className: 'pill', onclick: saveBackup }, 'Save a backup'), el('label', { className: 'pill file' }, 'Restore', file)),
    el('p', { style: 'margin:26px 0 0' }, `Version ${VERSION}. ` + (offline ? 'Saved on this phone, so it works with no connection.' : 'Not saved for offline use yet.')));
}
async function saveBackup() {
  const f = store.backup();
  if (iPhone && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') say('The backup could not be saved.'); } return; }
  const u = URL.createObjectURL(f), a = el('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ---- the pebble ----
// The outline turns, bulges and drifts on speeds that never line up, so it does not visibly repeat. calm is 1 for the pebble that
// holds the lettering or the number: it sways around its own shape, so the words always fit. On the sit it wanders freely.
function stone([cx, cy, R, s, wob, calm, sx, sy], t) {
  const n = 40, q = [], breath = 1 + 0.018 * Math.sin(t * Math.PI / 5), sway = (rate, by) => calm ? by * Math.sin(t * rate) : t * rate;
  const turnBy = calm ? 0.16 * Math.sin(t * 0.17) : t * 0.05, drift = calm ? 3 : 7;
  const x0 = cx + drift * Math.sin(t * 0.21 + s), y0 = cy + drift * 0.86 * Math.cos(t * 0.17 + s * 2);
  for (let i = 0; i < n; i++) {
    const b = i / n * Math.PI * 2, a = b + turnBy;
    const r = R * breath * (1 + wob * (0.085 * Math.sin(2 * a + s + sway(calm ? 0.23 : 0.13, 0.3)) + 0.05 * Math.sin(3 * a + s * 2.3 - sway(calm ? 0.31 : 0.19, 0.6)) + 0.022 * Math.sin(4 * a + s * 4.1 + sway(calm ? 0.27 : 0.11, 0.9))));
    q.push([x0 + r * sx * Math.cos(b), y0 + r * sy * Math.sin(b)]);
  }
  const mid = (a, b) => ((a[0] + b[0]) / 2).toFixed(1) + ' ' + ((a[1] + b[1]) / 2).toFixed(1);
  let d = 'M' + mid(q[n - 1], q[0]);
  q.forEach((p, i) => { d += 'Q' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' ' + mid(p, q[(i + 1) % n]); });
  return d + 'Z';
}
const stones = Object.fromEntries(['start', 'sit'].map((k) => [k, [...document.querySelectorAll('.' + k + ' [data-stone]')].map((e) => [e, e.dataset.stone.split(',').map(Number)])]));
const drawStones = (k, t) => { for (const [e, v] of stones[k]) e.setAttribute('d', stone(v, t)); };
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const on = { hello: 'start', home: 'start', start: 'start', setup: 'start', sit: 'sit' }[screen()];
  if (!on || calm.matches || now - last < 40) return;
  last = now; drawStones(on, now / 1000);
}

// ---- taps and swipes ----
const DO = { plan, begin: startSit, earlier: () => { month--; drawCalendar(); }, later: () => { month++; drawCalendar(); }, 'theme-before': () => turn(-1), 'theme-next': () => turn(1) };
stage.addEventListener('click', (e) => { const b = e.target.closest('[data-go],[data-do]'); if (b) b.dataset.go ? go(b.dataset.go) : DO[b.dataset.do](); });
$('hello').onclick = () => screen() === 'hello' ? go('home') : plan();
$('less').onclick = () => timeWheel.step(-1); $('more').onclick = () => timeWheel.step(1);
function swipe(e, act) {
  let from = null;
  e.addEventListener('pointerdown', (v) => { from = v.target.closest('.chips,input') ? null : [v.clientX, v.clientY]; });
  addEventListener('pointercancel', () => { from = null; });
  addEventListener('pointerup', (v) => {
    if (!from) return; const x = v.clientX - from[0], y = v.clientY - from[1]; from = null;
    if (Math.max(Math.abs(x), Math.abs(y)) < 40) return;
    // The swipe may end on a button; that must not count as a tap on it.
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60);
    act(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
  });
}
swipe(document.querySelector('.cal'), (w) => ({ down: () => go('home'), left: DO.later, right: DO.earlier })[w]?.());
swipe(document.querySelector('.setup'), (w) => ({ down: () => go('cal'), left: () => turn(1), right: () => turn(-1) })[w]?.());
addEventListener('focusout', () => setTimeout(() => scrollTo(0, 0), 50));

let seenDay = store.dayKey(new Date());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!sit && screen() === 'start') stop(); return; }
  keepAwake();
  if (sit && sounding() && player.ended) endSit(true); else if (sit && sounding() && player.paused) paused();
  const now = store.dayKey(new Date());
  if (now !== seenDay) { seenDay = now; day = now; month = 0; if (screen() === 'cal') drawCalendar(); }
  if (navigator.serviceWorker) navigator.serviceWorker.getRegistration('./').then((r) => r && r.update()).catch(() => {});
});

// ---- opening ----
fit(); new ResizeObserver(fit).observe(document.body); addEventListener('pageshow', fit);
drawStones('start', 0); drawStones('sit', 0); requestAnimationFrame(frame);
$('safari').hidden = !(iPhone && !installed);
$('ending').inert = true;
store.whenSaveFails(() => say('That could not be saved. The phone may be out of space.'));
const opened = Date.now();
await store.load(); set = store.doc.settings;
if (!THEMES.includes(set.theme)) set.theme = THEMES[0];
useTheme(set.theme); makeWheels(); recover(); await readTracks(); drawPlan();
setTimeout(() => { if (screen() === 'hello') go('home'); }, Math.max(0, 2500 - (Date.now() - opened)));

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { offline = true; if (screen() === 'settings') drawSettings(); });
  // A new version takes over on the first screen, once the opening has finished moving. Reloading sooner made the hills come in twice.
  const swap = () => { if (!sit && screen() === 'home' && Date.now() - opened > 5400) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    setTimeout(swap, Math.max(0, 5500 - (Date.now() - opened)));
    new MutationObserver(() => setTimeout(swap, 1000)).observe(stage, { attributeFilter: ['data-screen'] });
  });
}
