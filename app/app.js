import { VERSION, TIMES, START_MINUTES, SOUNDS, VOICES, THEMES, MAX_PRACTICES } from './config.js';
import * as store from './store.js';
import { scene } from './look.js';
import { prepare, begin, trySound, tryVoice, tryBalance, endSample, resume, carryOn, unlock, stop, player, sounding } from './audio.js';

const $ = (id) => document.getElementById(id), stage = $('stage'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const iPhone = /iPhone|iPod|iPad/.test(navigator.userAgent), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const ACTIVE = 'be-well-active', COUNTS_AFTER = 10;  // seconds. Mike wants a sit logged even when it stops early; under this it was a tap by mistake.
let minutes = START_MINUTES, month = 0, day = store.dayKey(new Date()), editing = null, set = null;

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
  editing = null; unpick();
  if (!sit && screen() === 'start') stop();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (to === 'cal' && screen() !== 'setup') { month = 0; day = store.dayKey(new Date()); }
  stage.dataset.screen = document.documentElement.dataset.screen = to;
  ({ cal: drawCalendar, setup: drawSetup, settings: drawSettings, start: mixSoon })[to]?.();
}
// The design is 390 by 844. A Safari tab is shorter than that, so it shrinks to fit.
function fit() {
  const { clientWidth: w, clientHeight: h } = document.body;
  const s = Math.min(w / 390, h / 844); stage.style.setProperty('--s', s.toFixed(4)); stage.style.setProperty('--side', Math.min(0, (390 - w / s) / 2).toFixed(2) + 'px'); for (const x of scenes) x.fit(w, h, s);
  document.documentElement.classList.toggle('below-status', installed && parseFloat(getComputedStyle($('inset')).paddingTop) === 0);
}

// ---- pickers ----
// Shift that puts the ink of a number, not its spacing box, on the center line. Values are each digit's edges in the font.
const BIG = { w: [587, 543, 580, 584, 575, 564, 586, 611, 614, 586], l: [46, 84, 52, 47, 31, 43, 43, 55, 50, 36], r: [542, 476, 534, 535, 554, 521, 544, 554, 565, 538] };
const SMALL = { w: Array(10).fill(600), l: [48, 110, 63, 49, 41, 75, 58, 54, 44, 47], r: [552, 538, 551, 534, 577, 557, 553, 542, 556, 542] };
function ink(n, f) { const s = String(n); let x = 0; for (let i = 0; i < s.length - 1; i++) x += f.w[+s[i]]; return (f.l[+s[0]] + x + f.r[+s[s.length - 1]]) / 2000; }

// Touch uses the browser's own scrolling, so it has the phone's normal glide. A mouse can also drag.
function wheel(e, look, onMove, onRest) {
  const step = 130, items = [...e.children];
  let idle, from = null, moved = 0, goal = null, still = true;
  const near = () => Math.max(0, Math.min(items.length - 1, Math.round(e.scrollTop / step)));
  const paint = (busy) => items.forEach((x, i) => { const [t, o] = look(i - e.scrollTop / step, busy); x.style.setProperty('--t', t); x.style.setProperty('--o', o); });
  const rest = () => { still = true; goal = null; paint(false); onRest(near()); };
  const to = (i, now) => { goal = Math.max(0, Math.min(items.length - 1, i)); if (goal === near() && still) { goal = null; return; } e.scrollTo({ top: goal * step, behavior: now || calm.matches ? 'auto' : 'smooth' }); };
  e.addEventListener('scroll', () => { still = false; paint(true); onMove(); clearTimeout(idle); idle = setTimeout(rest, 300); });
  e.addEventListener('pointerdown', (v) => { moved = 0; goal = null; if (v.pointerType === 'mouse') { from = { at: v.clientY, pos: e.scrollTop }; e.style.scrollSnapType = 'none'; } });
  addEventListener('pointermove', (v) => { if (!from) return; const by = v.clientY - from.at; moved = Math.max(moved, Math.abs(by)); e.scrollTop = from.pos - by * 1.4; });
  addEventListener('pointerup', () => { if (!from) return; from = null; if (moved > 6) e.scrollTo({ top: near() * step, behavior: 'smooth' }); setTimeout(() => { e.style.scrollSnapType = ''; }, 400); });
  e.addEventListener('keydown', (v) => { const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[v.key]; if (by) { v.preventDefault(); to((goal ?? near()) + by); } });
  paint(false);
  return {
    set: (i) => { goal = null; e.scrollTo({ top: i * step, behavior: 'auto' }); paint(false); },
    step: (by) => to((goal ?? near()) + by),
    get: () => goal ?? near(),
  };
}
let timeWheel;
const byId = (list, id) => Math.max(0, list.findIndex((x) => x.id === id));
function makeWheel() {
  $('time').append(...TIMES.map((n) => { const i = el('i', {}, String(n)); i.style.left = (0.5 * String(n).split('').reduce((a, c) => a + BIG.w[+c], 0) / 1000 - ink(n, BIG)).toFixed(3) + 'em'; return el('div', { 'data-i': '' }, el('span', {}, i)); }));
  timeWheel = wheel($('time'),
    (d, busy) => { const a = Math.min(1.6, Math.abs(d)); return [`translateY(${(-d * 44).toFixed(1)}px) scale(${(1 - 0.5 * Math.min(1, a)).toFixed(3)})`, busy ? Math.max(0, 1 - 0.62 * a).toFixed(2) : a < 0.5 ? 1 : 0]; },
    () => { $('unit').style.opacity = 0; }, (i) => { $('unit').style.opacity = 1; minutes = TIMES[i]; drawPlan(); mixSoon(); });
}
// Plays a sound or a voice as it is picked. The sound carries on until Begin or another screen, and voices say hello over it.
function taste(kind) {
  if (screen() !== 'start' || sit) return;
  (kind === 'sound' ? trySound : tryVoice)(choices()).catch(() => {});  // a missed sample is not worth a message
}
function drawPlan() {
  const i = TIMES.indexOf(minutes);
  $('less').disabled = i === 0; $('more').disabled = i === TIMES.length - 1;
  $('time').setAttribute('aria-label', `Length, ${minutes} minutes. Scroll to change`);
  $('sound').querySelector('b').textContent = SOUNDS[byId(SOUNDS, set.sound)].name;
  $('voice').querySelector('b').textContent = VOICES[byId(VOICES, set.voice)].name;
}
function plan() { minutes = START_MINUTES; timeWheel.set(TIMES.indexOf(minutes)); drawPlan(); go('start'); unlock(); }

// ---- the Sound and Voice panels ----
const option = (on, act, ...kids) => el('button', { className: 'pill', 'aria-pressed': on, onclick: act }, ...kids);
function pickSound(id) {
  change({ sound: id }); drawSounds(); drawPlan(); taste('sound'); mixSoon();
}
function hum() { change({ under: !set.under }); drawSounds(); if (set.sound !== 'none') taste('sound'); mixSoon(); }
function drawSounds() {
  const now = SOUNDS[byId(SOUNDS, set.sound)], out = [];
  for (const group of ['Nature', 'Binaural, for earbuds']) {
    out.push(el('h2', {}, group), el('div', { className: 'options' }, ...SOUNDS.filter((x) => x.group === group).map((x) => option(x === now, () => pickSound(x.id), x.name))));
    // Binaural sounds play on their own, so the hum has nothing to go under.
    if (group === 'Nature') out.push(el('button', { className: 'row', role: 'switch', 'aria-checked': !!set.under, disabled: !!now.beat || now.id === 'none', onclick: hum }, el('span', { className: 'name' }, 'Soft hum underneath'), el('span', { className: 'switch' })));
  }
  out.push(el('div', { className: 'options none' }, option(now.id === 'none', () => pickSound('none'), SOUNDS[0].name)));
  redraw('sound-options', out);
}
function drawVoices() {
  const now = VOICES[byId(VOICES, set.voice)], choose = (more) => { change(more); drawVoices(); drawPlan(); taste('voice'); mixSoon(); };
  redraw('voice-options', [
    el('div', { className: 'options voices' }, ...[...VOICES.filter((x) => x.id !== 'none'), VOICES[0]].map((x) => option(x === now, () => choose({ voice: x.id }), x.name))),
    balance('balance', () => { if (screen() === 'start' && !sit) tryBalance(choices()).catch(() => {}); }, mixSoon)]);
}
// One slider from the voice to the background. Both play while it moves.
function balance(id, moved, chosen) {
  const off = set.voice === 'none' || set.sound === 'none', say = (v) => v < 0 ? 'More voice, ' + -v + ' of 10' : v > 0 ? 'More background, ' + v + ' of 10' : 'Even';
  const s = el('input', { type: 'range', id, min: -10, max: 10, step: 1, disabled: off, 'aria-label': 'Balance between voice and background', 'aria-valuetext': say(set.balance) });
  s.value = off ? 0 : set.balance;
  s.addEventListener('input', () => { set.balance = +s.value; s.setAttribute('aria-valuetext', say(set.balance)); moved(); });
  s.addEventListener('change', () => { change({ balance: +s.value }); moved(); chosen(); });
  return el('div', { className: 'balance' + (off ? ' off' : '') }, el('div', { className: 'ends', 'aria-hidden': 'true' }, el('span', {}, 'Voice'), el('span', {}, 'Background')), s,
    el('p', {}, off ? 'Pick both a voice and a sound to set this.' : 'Slide toward the one you want to hear more.'));
}
// Draws a panel again without losing the place of someone using a keyboard or VoiceOver.
function redraw(id, kids) {
  const e = $(id), at = [...e.querySelectorAll('button')].indexOf(document.activeElement);
  e.replaceChildren(...kids); if (at >= 0) e.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
function pick(kind) {
  kind === 'sound' ? drawSounds() : drawVoices();
  stage.dataset.pick = kind; $('pick-' + kind).inert = false; document.querySelector('.plan').inert = true;
  $('pick-' + kind).querySelector('.outline').focus({ preventScroll: true });
}
function unpick() {
  const kind = stage.dataset.pick; if (!kind) return;
  delete stage.dataset.pick; endSample(); $('pick-' + kind).inert = true; document.querySelector('.plan').inert = false; $(kind).focus({ preventScroll: true });
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') unpick(); });

// ---- the sit ----
const choices = () => ({ minutes, sound: set.sound, under: set.under, voice: set.voice, balance: set.balance });
let mixTimer, wakeLock = null, sit = null, hush;
function mixSoon() { clearTimeout(mixTimer); mixTimer = setTimeout(() => { if (screen() === 'start' && !sit) prepare(choices()).catch(() => {}); }, 350); }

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
  drawPlan();
  const o = choices(), now = new Date();
  sit = { id: 's-' + now.getTime().toString(36), day: store.dayKey(now), started: now.toISOString(), minutes, sound: o.sound, voice: o.voice, seconds: 0 };
  mixed = o.balance; noteProgress(); go('sit'); showEnding(false); keepAwake();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Be Well', artist: SOUNDS[byId(SOUNDS, o.sound)].name, artwork: [{ src: new URL('icon-be-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] });
    // No skipping from the lock screen: one bump would jump past the check-in.
    for (const a of ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack']) try { navigator.mediaSession.setActionHandler(a, null); } catch (e) { /* not offered here */ }
  }
  const mine = sit;
  try { await begin(o, () => paused()); }
  catch (e) {
    if (sit !== mine) return;
    sit = null; forget(); stop(); letSleep(); go('start');
    say('The sound could not be loaded. Connect once so the app can save it, then try again.');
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
  $('ending').classList.toggle('on', on); $('resume').hidden = !held; $('pause').hidden = held || !sounding(); $('ending').inert = !on;
  $('paused').textContent = held ? 'Paused' : ''; $('paused').classList.toggle('on', !!held);
  if (!held) { $('mix').classList.remove('on'); $('mix').inert = true; clearTimeout(remix); }
  if (on && !held) hush = setTimeout(() => showEnding(false), 5000);
}
function paused() { if (!sit) return; showEnding(true, true); drawMix(); }
// The balance on the Pause screen. The sit is one finished track, so a change is mixed again from the second where it stopped.
let mixed = 0, remix;
const changed = () => ({ ...choices(), from: player.currentTime });
function drawMix() {
  const m = $('mix'); if (m.classList.contains('on') || !sounding() || set.sound === 'none' || set.voice === 'none') return;
  m.replaceChildren(balance('mix-balance', () => { if (sit && player.paused && sounding()) tryBalance(choices(), player.currentTime).catch(() => {}); },
    () => { clearTimeout(remix); remix = setTimeout(() => { if (sit && player.paused && sounding() && set.balance !== mixed) prepare(changed()).catch(() => {}); }, 350); }));
  m.classList.add('on'); m.inert = false;
}
async function resumeSit() {
  keepAwake();
  if (set.balance === mixed || !sounding()) { carryOn().catch(() => {}); return; }
  const o = changed(), mine = sit; showEnding(false);
  if (await resume(o, () => paused()) && sit === mine) mixed = o.balance;
}
player.addEventListener('timeupdate', () => { if (sit && sounding() && player.currentTime - sit.seconds >= 5) { sit.seconds = Math.floor(player.currentTime); noteProgress(); } });
player.addEventListener('pause', () => { if (sit && sounding() && !player.ended && player.currentTime > 0) { sit.seconds = Math.floor(player.currentTime); noteProgress(); paused(); } });
player.addEventListener('playing', () => {
  if (!sit || !sounding()) return;
  // If the phone dropped the track during a call or another app, it starts again from the top. Go back to where the sit was.
  if (player.currentTime < sit.seconds - 10) player.currentTime = sit.seconds;
  if ($('mix').classList.contains('on')) carryOn().catch(() => {});  // resumed from the lock screen: the slider's sample stops
  showEnding(false);
});
player.addEventListener('ended', () => endSit(true));
$('wake').onclick = () => { if (player.paused && sounding()) paused(); else showEnding(!$('ending').classList.contains('on')); };
$('pause').onclick = () => player.pause();
$('end').onclick = () => endSit(false);
$('resume').onclick = resumeSit;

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
let painted = false;
function paintScenes() { for (const x of scenes) x.paint(painted && !calm.matches); painted = true; }
function useTheme(name) { document.documentElement.dataset.theme = name; paintScenes(); $('theme').textContent = name; setTimeout(() => { document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--k0').trim(); }, 800); }
function turn(by) { const t = THEMES[(THEMES.indexOf(set.theme) + by + THEMES.length) % THEMES.length]; change({ theme: t }); useTheme(t); }
function nameForm(p) {
  const input = el('input', { type: 'text', id: 'name', maxLength: 18, placeholder: 'What is it?', 'aria-label': 'Name of the practice', value: p ? p.name : '', autocomplete: 'off', enterKeyHint: 'done' });
  const f = el('form', { onsubmit: (e) => {
    e.preventDefault(); if (!input.value.trim()) return;
    if (p ? !store.renamePractice(p.id, input.value) : store.addPractice(input.value, MAX_PRACTICES) !== 'ok') { say('That name is already on the list.'); return; }
    editing = null; input.blur(); drawSetup();
  } }, input, el('button', { type: 'submit', className: 'pill fill' }, p ? 'Save' : 'Add'));
  if (!p) return [f];
  return [f, el('button', { className: 'pill', style: 'margin:10px 0 6px', onclick: () => askRemove(p) }, 'Remove')];
}
// Asks before a practice goes, right where its row was.
function askRemove(p) { editing = '-' + p.id; drawSetup(); $('ask').focus({ preventScroll: true }); }
function removeForm(p) {
  const n = store.marks(p.id), gone = (act) => () => { act(p.id); editing = null; drawSetup(); say(`${p.name} is removed.`); };
  const choices = n ? [['Remove, and erase its marks', gone(store.erasePractice)], ['Remove, but keep its marks', gone(store.removePractice)]] : [['Remove', gone(store.erasePractice)]];
  return el('div', { className: 'ask', id: 'ask', tabIndex: -1, role: 'group', 'aria-label': `Remove ${p.name}?` }, el('h2', {}, `Remove ${p.name}?`),
    el('p', {}, n ? `It's marked on ${n} ${n === 1 ? 'day' : 'days'}. Marks you keep come back if you add the same name again. Nothing else changes.` : 'It has no marks on the calendar. Nothing else changes.'),
    ...choices.map(([name, act]) => el('button', { className: 'pill', onclick: act }, name)), el('button', { className: 'pill fill', onclick: () => { editing = null; drawSetup(); } }, 'Cancel'));
}
function binIcon() { const s = shape('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }); s.append(shape('path', { d: 'M3.5 5.5H16.5M8 5.5V3.5H12V5.5M5.2 5.5L6 16.5H14L14.8 5.5M8.6 8.8V13.2M11.4 8.8V13.2' })); return s; }
function drawSetup() {
  const list = store.practices(), out = [];
  $('on-calendar').style.visibility = list.length ? '' : 'hidden';
  for (const p of list) {
    if (editing === p.id) { out.push(...nameForm(p)); continue; }
    if (editing === '-' + p.id) { out.push(removeForm(p)); continue; }
    const s = shape('svg', { width: 52, height: 52, viewBox: '0 0 52 52', 'aria-hidden': 'true' });
    s.append(shape('circle', { cx: 26, cy: 26, r: 12.5, style: 'fill:var(--text)', opacity: 0.16 }), shape('circle', { cx: 26, cy: 26, r: RADII[p.slot % 4], fill: 'none', 'stroke-width': 1.9, style: 'stroke:' + color(p) }));
    const sw = el('button', { className: 'switch', role: 'switch', 'aria-checked': p.shown !== false, 'aria-label': p.name + ' on calendar', onclick: () => { p.shown = p.shown === false; store.save(); drawSetup(); } });
    sw.style.setProperty('--c', color(p));
    out.push(el('div', { className: 'row' }, s, el('button', { className: 'name', 'aria-label': 'Change ' + p.name, onclick: () => { editing = p.id; drawSetup(); } }, p.name), sw, el('button', { className: 'bin', 'aria-label': 'Remove ' + p.name, onclick: () => askRemove(p) }, binIcon())));
  }
  if (editing === 'new') out.push(...nameForm(null));
  else if (!editing && list.length < MAX_PRACTICES) out.push(el('button', { className: 'pill', style: 'margin-top:14px', onclick: () => { editing = 'new'; drawSetup(); $('name').focus({ preventScroll: true }); } }, 'Add a practice'));
  $('practices').replaceChildren(...out);
}

// ---- settings ----
let offline = false;
function drawSettings() {
  const file = el('input', { type: 'file', accept: '.json,application/json,text/plain', 'aria-label': 'Restore a backup', onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const ok = await store.restore(await f.text(), MAX_PRACTICES); set = store.doc.settings; useTheme(set.theme); drawSettings();
    say(ok ? 'Restored. Nothing already on this phone was removed.' : 'That file is not a Be Well backup.');
  } });
  $('settings').replaceChildren(
    el('section', {}, el('button', { className: 'row', role: 'switch', 'aria-checked': !!set.awake, onclick: () => { change({ awake: !set.awake }); drawSettings(); } }, el('span', { className: 'name' }, 'Keep the screen on'), el('span', { className: 'switch' }))),
    el('section', {}, el('h2', {}, 'Backup'),
    el('p', {}, 'Your records are only on this phone. Deleting Be Well from the Home Screen deletes them, so save a backup first.'),
    el('div', { className: 'choice' }, el('button', { className: 'pill', onclick: saveBackup }, 'Save a backup'), el('label', { className: 'pill file' }, 'Restore', file))),
    el('section', {}, el('p', { className: 'version' }, `Version ${VERSION}. ` + (offline ? 'Saved on this phone, so it works with no connection.' : 'Not saved for offline use yet.'))));
}
async function saveBackup() {
  const f = store.backup();
  if (iPhone && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') say('The backup could not be saved.'); } return; }
  const u = URL.createObjectURL(f), a = el('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ---- the pebbles ----
const day0 = scene($('day'), false), night0 = scene($('night'), true), scenes = [day0, night0], words = document.querySelector('.hello svg');
let last = 0, leftHello = screen() === 'hello' ? null : -1e9;
let satAt = null, near = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const sitting = screen() === 'sit';
  if (!sitting && !['hello', 'home', 'start', 'settings'].includes(screen())) return;
  // The sit moves slowest and lasts longest, so it draws less often to go easy on the battery.
  if (now - last < (calm.matches ? 250 : sitting ? 48 : 30)) return;
  last = now;
  if (leftHello === null && screen() !== 'hello') leftHello = now;
  const k = calm.matches ? 1 : leftHello === null ? 0 : Math.min(1, (now - leftHello) / 2600), open = 1 - (1 - k) ** 3, t = calm.matches ? 3 : now / 1000;
  if (!sitting) { satAt = null; near = 0; } else satAt ??= now;
  // How much of the sit has passed, from the track itself, so it holds still in a pause and is right after the phone was locked. It never goes back.
  if (sitting && sit && sounding()) near = Math.max(near, Math.min(1, player.currentTime / (sit.minutes * 60)));
  // The pebbles take the same nine seconds as the sound: a slow start, then they spread as it comes back.
  const u = calm.matches ? 1 : sitting ? Math.min(1, (now - satAt) / 9000) : 0;
  if (sitting) night0.draw(t, 1, u * u * (3 - 2 * u), near); else { day0.draw(t, open); words.style.transform = open < 1 ? `translateY(${(56 * (1 - open)).toFixed(2)}px)` : ''; }
}

// ---- taps and swipes ----
const DO = { 'pick-sound': () => pick('sound'), 'pick-voice': () => pick('voice'), unpick, plan, begin: startSit, earlier: () => { month--; drawCalendar(); }, later: () => { month++; drawCalendar(); }, 'theme-before': () => turn(-1), 'theme-next': () => turn(1) };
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
for (const k of ['sound', 'voice']) swipe($('pick-' + k), (w) => { if (w === 'down') unpick(); });
swipe(document.querySelector('.setup'), (w) => { if (w === 'down') go('cal'); });
swipe(document.querySelector('.settings'), (w) => { if (w === 'down') go('home'); });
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
useTheme(document.documentElement.dataset.theme); fit(); new ResizeObserver(fit).observe(document.body); addEventListener('pageshow', fit);
requestAnimationFrame(frame);
$('safari').hidden = !(iPhone && !installed);
$('ending').inert = true;
store.whenSaveFails(() => say('That could not be saved. The phone may be out of space.'));
const opened = Date.now();
await store.load(); set = store.doc.settings;
if (!THEMES.includes(set.theme)) set.theme = 'Fern';
useTheme(set.theme); makeWheel(); recover(); drawPlan();
setTimeout(() => { if (screen() === 'hello') go('home'); }, Math.max(0, 2500 - (Date.now() - opened)));

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { offline = true; if (screen() === 'settings') drawSettings(); });
  // A new version takes over on the first screen, once the opening has finished moving. Reloading sooner played it twice.
  const swap = () => { if (!sit && screen() === 'home' && Date.now() - opened > 5400) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    setTimeout(swap, Math.max(0, 5500 - (Date.now() - opened)));
    new MutationObserver(() => setTimeout(swap, 1000)).observe(stage, { attributeFilter: ['data-screen'] });
  });
}
