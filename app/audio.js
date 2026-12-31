// Builds a whole sit as one track before it starts, then plays it in a plain audio element. This is the method that kept
// playing with the phone locked: no timers, no mixing and no second sound while the phone sleeps.
//
// To keep long sits light, the background is mixed once as a loop of an even number of seconds, and the track is a list of pieces
// that point back at that loop. Only the parts with a voice or a fade are mixed separately.
import { SOUNDS, VOICES, HUM, PAUSE } from './config.js';

const PLAIN = 24000;  // samples per second
const BED_LEVEL = 0.055, BEAT_LEVEL = 1.35, LOOP = 180, VOICE_LEVEL = 1.5, BELL_LEVEL = 0.38 / VOICE_LEVEL, OPEN_AT = 6, FADE_OUT = 9;
// From the setup screen into a sit, in seconds, at the pace the pebbles breathe: 4 out, 5 in. They cross by two, so the turn is quiet but never empty.
const OUT = 4, IN_AT = 2, IN = 5;
// The balance between voice and background goes from -10 (toward the voice) to 10, at 1.5 decibels a step. 0 is the mix as designed.
// It only ever turns one of the two down, so nothing gets louder than it was made to be. On its own, each plays in full.
const STEP = 1.5, turned = (steps) => 10 ** (-STEP * steps / 20);
const levels = (o) => { const b = o.voice === 'none' || o.sound === 'none' ? 0 : o.balance || 0; return { voice: turned(Math.max(0, b)), bed: turned(Math.max(0, -b)) }; };
const BACK = 2;  // seconds that a sit takes to fade in after its balance was changed
const rise = (t) => { const u = Math.min(1, Math.max(0, (t - IN_AT) / IN)); return 0.5 - 0.5 * Math.cos(Math.PI * u); };
const breathe = () => new Promise((r) => setTimeout(r));
const byId = (list, id) => list.find((x) => x.id === id) || list[0];

async function decode(data, channels, rate) { return new OfflineAudioContext(channels, 1, rate).decodeAudioData(data); }
async function fetched(path) { const r = await fetch(new URL('audio/' + path, import.meta.url)); if (!r.ok) throw Error(path + ' ' + r.status); return r.arrayBuffer(); }

// ---- the background loop ----
// Blends what follows the loop's end into its start, so the repeat can't be heard.
// even: for a file that already runs on into its own start, where the two parts are the same sound.
function foldChannel(x, skip, n, fade, even) {
  const y = x.slice(skip, skip + n);
  for (let i = 0; i < fade; i++) { const u = i / fade, t = u * Math.PI / 2; y[i] = y[i] * (even ? u : Math.sin(t)) + x[skip + n + i] * (even ? 1 - u : Math.cos(t)); }
  return y;
}
async function bed(sound, rate) {
  let ch = null, seconds = 2;
  if (sound.bed) {
    const b = await decode(await fetched('beds/' + sound.bed + '.mp3'), 2, rate), skip = 2400;
    const fade = Math.floor(Math.min(rate, b.length / 4)); seconds = 2 * Math.floor((b.length - 2 * skip - fade) / rate / 2);
    ch = []; for (let c = 0; c < 2; c++) ch.push(foldChannel(b.getChannelData(Math.min(c, b.numberOfChannels - 1)), skip, seconds * rate, fade, sound.real));
  }
  if (!ch) return null;
  let sum = 0, peak = 0, n = 0;
  for (const x of ch) for (let i = 0; i < x.length; i += 7) { const v = Math.abs(x[i]); sum += v * v; n++; if (v > peak) peak = v; }
  return { ch, seconds, gain: Math.min(BED_LEVEL / (Math.sqrt(sum / n) || 1), 0.7 / (peak || 1)) * (sound.level || 1) };
}
// A binaural track. The two channels are never mixed: the beat is the difference between them.
async function beatTrack(id, rate) {
  const b = await decode(await fetched('beats/' + id + '.mp3'), 2, rate), skip = Math.round(rate / 10);
  return [0, 1].map((c) => foldChannel(b.getChannelData(c), skip, LOOP * rate, rate, true));
}
// Which binaural track plays: the sound itself, or the hum underneath.
const beatOf = (o) => { const s = byId(SOUNDS, o.sound); return s.beat || (s.id === 'none' || !o.under ? 'none' : HUM.beat); };
let loopKey = '', loopHeld = null;
const loopKeyOf = (o, rate) => [o.sound, beatOf(o), rate].join();
// The sound and the beat, mixed to repeat together. Each part goes round at its own length, and a part that is midway when the
// loop ends is blended back into where it began.
async function loop(o, rate) {
  const sound = byId(SOUNDS, o.sound), key = loopKeyOf(o, rate);
  if (key === loopKey && loopHeld) return loopHeld;
  loopHeld = null;
  const b = await bed(sound, rate), id = beatOf(o), layers = b ? [[b.ch, b.gain]] : [];
  if (id !== 'none') layers.push([await beatTrack(id, rate), BEAT_LEVEL * (sound.beat ? 1 : HUM.level)]);
  const seconds = id === 'none' ? (b ? b.seconds : 2) : LOOP, total = seconds * rate, blend = Math.min(4, seconds / 4) * rate;
  const pcm = new Int16Array(total * 2);
  for (let s = 0; s < seconds; s++) {
    for (let i = 0, at = s * rate; i < rate; i++, at++) for (let c = 0; c < 2; c++) {
      let v = 0;
      for (const [ch, gain] of layers) {
        const x = ch[c], n = x.length; let y = x[at % n];
        if (at < blend && total % n) { const t = at / blend * Math.PI / 2; y = y * Math.sin(t) + x[(total + at) % n] * Math.cos(t); }
        v += y * gain;
      }
      pcm[2 * at + c] = limit(v) * 32767;
    }
    if (s % 5 === 4) await breathe();
  }
  loopKey = key; return loopHeld = { pcm, seconds, blob: new Blob([pcm]) };
}
async function turnedDown(l, gain) {
  if (gain === 1) return l;
  const pcm = new Int16Array(l.pcm.length);
  for (let i = 0; i < pcm.length; i++) { pcm[i] = Math.round(l.pcm[i] * gain); if (i % 960000 === 0) await breathe(); }
  return { pcm, seconds: l.seconds, blob: new Blob([pcm]) };
}
const limit = (v) => { const a = Math.abs(v); return a <= 0.75 ? v : Math.sign(v) * (0.75 + 0.24 * Math.tanh((a - 0.75) / 0.24)); };

// ---- voices ----
function bell(rate, strikes) {
  const every = 5, ring = 14, x = new Float32Array(Math.round(rate * ((strikes - 1) * every + ring)));
  for (let k = 0; k < strikes; k++) for (let i = 0, at = k * every * rate; i < ring * rate; i++, at++) {
    const t = i / rate; let v = 0;
    for (const [r, g, d] of [[1, 1, 4.2], [2.71, 0.4, 2.4], [5.15, 0.13, 1.1]]) v += g * Math.sin(2 * Math.PI * 262 * r * t) * Math.exp(-t / d);
    x[at] += BELL_LEVEL * v * Math.min(1, t / 0.012) * Math.min(1, (ring - t) / 2);
  }
  return x;
}
const voices = {};
async function voice(id, rate) {
  const key = id + rate;
  if (voices[key]) return voices[key];
  if (id === 'none') return { open: [], checkin: null, close: null };
  if (id === 'bell') { const one = bell(rate, 1); return voices[key] = { open: [one], checkin: one, close: bell(rate, 3) }; }
  const clips = await Promise.all(['1', '2', '3', '4', '5', 'checkin', 'close'].map(async (f) => (await decode(await fetched('voices/' + id + '/' + f + '.mp3'), 1, rate)).getChannelData(0)));
  return voices[key] = { open: clips.slice(0, 5), checkin: clips[5], close: clips[6] };
}
// Where each cue goes. The check-in is halfway, or a little later if the opening is still settling.
export function plan(total, v, pause, rate, openAt = OPEN_AT) {
  const cues = []; let at = openAt;
  if (!v.close) return cues;
  if (!v.open.length) return [{ clip: v.close, at: total - v.close.length / rate - 1 }];
  for (const clip of v.open) { cues.push({ clip, at }); at += clip.length / rate + pause; }
  const opened = at - pause, close = total - v.close.length / rate - FADE_OUT - 1, mid = Math.max(total / 2, opened + 30);
  if (mid + v.checkin.length / rate + 20 < close) cues.push({ clip: v.checkin, at: mid });
  cues.push({ clip: v.close, at: close });
  return cues;
}

function header(bytes, rate) {
  const h = new DataView(new ArrayBuffer(44)), text = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); h.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt ');
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 4, true);
  h.setUint16(32, 4, true); h.setUint16(34, 16, true); text(36, 'data'); h.setUint32(40, bytes, true);
  return h.buffer;
}
const openAt = (o) => hasSound(o) ? IN_AT + IN + 2 : OPEN_AT;  // the voice waits until the sound is back
export async function build(o) {
  const rate = PLAIN, total = o.minutes * 60;
  const level = levels(o), l = await turnedDown(await loop(o, rate), level.bed), v = await voice(byId(VOICES, o.voice).id, rate);
  // With no sound and no voice, nothing would say that the time is up, so one bell does.
  if (o.sound === 'none' && o.voice === 'none') v.close = bell(rate, 1);
  const cues = plan(total, v, PAUSE, rate, openAt(o));
  // Whole-second spans that need mixing of their own, joined where they touch.
  // from: this mix takes over a paused sit at that second. It is silent just before it, in case the player lands early, and then fades in.
  const { from: back } = o, takes = back === undefined ? [] : [[Math.max(0, Math.floor(back) - 1), Math.min(total, Math.ceil(back) + BACK)]];
  const returning = (t) => back === undefined || t < back - 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - back) / BACK)));
  const spans = [[0, IN_AT + IN], ...takes, ...cues.map((c) => [Math.floor(c.at), Math.ceil(c.at + c.clip.length / rate)]), [total - FADE_OUT, total]].sort((a, b) => a[0] - b[0]);
  const own = [];
  for (const s of spans) { const last = own[own.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else own.push([...s]); }
  const parts = [header(total * rate * 4, rate)], period = l.seconds * rate;
  const plainUntil = (from, to) => {
    while (from < to) { const off = from % l.seconds, n = Math.min(l.seconds - off, to - from); parts.push(n === l.seconds ? l.blob : l.blob.slice(off * rate * 4, (off + n) * rate * 4)); from += n; }
  };
  let at = 0;
  for (const [a, b] of own) {
    plainUntil(at, a);
    const n = (b - a) * rate, from = a * rate, end = total * rate, talk = new Float32Array(n), pcm = new Int16Array(n * 2);
    for (const c of cues) { const start = Math.round(c.at * rate) - from; for (let i = Math.max(0, -start); i < c.clip.length && start + i < n; i++) talk[start + i] += c.clip[i] * VOICE_LEVEL * level.voice; }
    for (let i = 0; i < n; i++) {
      const t = from + i, k = 2 * (t % period), g = Math.min(rise(t / rate), (end - 1 - t) / (FADE_OUT * rate)), q = returning(t / rate);
      pcm[2 * i] = limit((l.pcm[k] / 32767 * g + talk[i]) * q) * 32767; pcm[2 * i + 1] = limit((l.pcm[k + 1] / 32767 * g + talk[i]) * q) * 32767;
      if (i % (rate * 5) === 0) await breathe();
    }
    parts.push(new Blob([pcm])); at = b;
  }
  plainUntil(at, total);
  return { blob: new Blob(parts, { type: 'audio/wav' }), total, cues: cues.map((c) => c.at) };
}

// ---- playing ----
export const player = new Audio();
player.preload = 'auto';
let url = null, track = null, ready = null, run = 0;
const keyOf = (o) => JSON.stringify([o.minutes, o.sound, o.under, o.voice, o.balance, o.from]);
let queue = Promise.resolve();
// Mixes ahead of time while the choices are still on screen, so Begin starts at once. Builds run one after another.
export function prepare(o) {
  const key = keyOf(o);
  if (ready && ready.key === key) return ready.job;
  const mine = ready = { key, track: null, job: null };
  mine.job = queue = queue.catch(() => {}).then(async () => { if (ready !== mine) throw Error('stale'); return mine.track = await build(o); });
  mine.job.catch(() => { if (ready === mine) ready = null; });
  return mine.job;
}
function use(blob, repeat) { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(track = blob); player.loop = repeat; player.src = url; }
// Silence on repeat. It holds the iPhone's permission to play for the sit that follows.
function hold() { use(new Blob([header(PLAIN * 40, PLAIN), new Int16Array(PLAIN * 20)], { type: 'audio/wav' }), true); return player.play(); }
// Call from a tap. The sit's track starts with silence and then a slow fade in. The background from the setup screen carries on at
// full level until that track is really playing, however long it takes to mix, and only then fades out, so the two make one slow breath.
export async function begin(o, onBlocked) {
  const mine = ++run, job = prepare(o), held = ready;
  hush(1);
  if (preview && preview.key !== loopKeyOf(o, PLAIN)) endPreview(1);
  let going;
  if (held.track) { use(held.track.blob, false); going = player.play(); }
  else {
    hold().catch(() => {});
    let t; try { t = await job; } catch (e) { if (mine === run) throw e; return null; }
    if (mine !== run) return null;
    use(t.blob, false); going = player.play();
  }
  try { await going; } catch (e) { if (mine === run) { cut(); onBlocked(); } return null; }
  while (preview && mine === run && !player.paused && !(player.currentTime > 0)) await new Promise((r) => setTimeout(r, 20));
  if (mine === run) endPreview(Math.max(0.3, OUT - player.currentTime));
  return mine === run ? held.track : null;
}
// Call from a tap. Carries a paused sit on with a new balance: the same track mixed again, from the second where it stopped (o.from).
// Like Begin, it holds the player with silence if the mix isn't ready. If the mix fails, the sit goes on as it was.
export async function resume(o, onBlocked) {
  const mine = ++run, was = track, job = prepare(o), held = ready;
  hush(0.6);
  const go = async (blob) => {
    use(blob, false); const here = url;
    player.addEventListener('loadedmetadata', () => { if (url === here) player.currentTime = o.from; }, { once: true });
    await player.play();
  };
  try {
    if (held.track) await go(held.track.blob);
    else {
      hold().catch(() => {});
      let blob, same = true; try { blob = (await job).blob; } catch (e) { blob = was; same = false; }
      if (mine !== run) return null;
      await go(blob); if (!same) { endPreview(0.6); return false; }
    }
  } catch (e) { if (mine === run) { cut(); onBlocked(); } return null; }
  while (preview && mine === run && !player.paused && player.currentTime < o.from) await new Promise((r) => setTimeout(r, 20));
  if (mine === run) endPreview(BACK);
  return true;
}
// Ends what the slider was playing when the sit goes on by itself, unchanged.
export function carryOn() { hush(0.3); endPreview(0.3); return player.play(); }
player.addEventListener('pause', () => { if (sounding() && player.currentTime > 0) cut(); });

// ---- trying sounds and voices on the setup screen ----
// These play through Web Audio, because an iPhone won't change the level of a player, so nothing there can fade. The background
// repeats on its own and a voice says hello over it. A sit never uses Web Audio, which stops when the phone locks.
let ctx = null, speaking = null, talk = 0, preview = null;
const hasSound = (o) => o.sound !== 'none';
export const previewing = () => preview && preview.key;
async function awake() {
  if (!ctx) return false;
  if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  return ctx.state === 'running';
}
let resting; const rest = () => { clearTimeout(resting); resting = setTimeout(() => { if (ctx && !preview && !speaking) ctx.suspend().catch(() => {}); }, 6000); };
// Each sound goes through four level controls in a row: its fade in, its fade out, a quick stop that works in the middle of either, and the balance.
function start(buffer, repeat, level, at = 0) {
  const source = ctx.createBufferSource(), gains = [0, 1, 2, 3].map(() => ctx.createGain());
  source.buffer = buffer; source.loop = repeat; source.connect(gains[0]).connect(gains[1]).connect(gains[2]).connect(gains[3]).connect(ctx.destination);
  gains[3].gain.value = level; source.onended = () => gains[3].disconnect(); source.start(0, at);
  return { source, gains };
}
// Eases a sound out along half a wave, with no corner at either end.
function ease({ source, gains }, seconds, at = 1) {
  const now = ctx.currentTime;
  gains[at].gain.setValueCurveAtTime(Float32Array.from({ length: 65 }, (_, i) => 0.5 + 0.5 * Math.cos(Math.PI * i / 64)), now, seconds); source.stop(now + seconds + 0.05);
}
let leaving = null;
function endPreview(seconds) { if (!preview) return; const p = leaving = preview; preview = null; ease(p, seconds); rest(); }
// Pause and End stop it at once, even while it is on its way out.
function cut() { endPreview(0.2); if (leaving && !leaving.cut) { leaving.cut = true; try { ease(leaving, 0.2, 2); } catch (e) { /* it had ended */ } } leaving = null; }
async function greeting(o, rate) {
  const x = o.voice === 'bell' ? bell(rate, 1) : (await decode(await fetched('voices/' + o.voice + '/greeting.mp3'), 1, rate)).getChannelData(0);
  return x.map((v) => limit(v * VOICE_LEVEL));
}
// Moves what is playing now to the balance in o.
function level(o) {
  if (!ctx) return;
  const to = levels(o);
  for (const [s, v] of [[preview, to.bed], [speaking, to.voice]]) if (s) s.gains[3].gain.setTargetAtTime(v, ctx.currentTime, 0.06);
}
function hush(fade = 0.06) { talk++; if (!speaking) return; const s = speaking; speaking = null; ease(s, fade); rest(); }
export async function trySound(o, at = 0) {
  level(o);
  if (!hasSound(o)) { run++; endPreview(0.6); return; }
  const rate = PLAIN, key = loopKeyOf(o, rate);
  if (preview && preview.key === key) return;
  const mine = ++run, job = queue = queue.catch(() => {}).then(() => { if (mine !== run) throw Error('stale'); return loop(o, rate); });
  const l = await job;
  if (mine !== run || !(await awake()) || mine !== run) return;
  const n = l.pcm.length / 2, b = ctx.createBuffer(2, n, rate), x = b.getChannelData(0), y = b.getChannelData(1);
  for (let i = 0; i < n; i++) { x[i] = l.pcm[2 * i] / 32767; y[i] = l.pcm[2 * i + 1] / 32767; }
  endPreview(0.8);
  preview = { key, ...start(b, true, levels(o).bed, at % l.seconds) }; const g = preview.gains[0].gain, now = ctx.currentTime;
  g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + 1);
}
export async function tryVoice(o) {
  hush(); level(o);
  const mine = talk;
  if (o.voice === 'none') return;
  if (hasSound(o)) await trySound(o).catch(() => {});
  if (mine !== talk || !(await awake())) return;
  const x = await greeting(o, ctx.sampleRate);
  if (mine === talk) speak(x, o);
}
function speak(x, o, sample, rate = ctx.sampleRate, ended) {
  const b = ctx.createBuffer(1, x.length, rate); b.copyToChannel(x, 0);
  const s = speaking = { sample, ...start(b, false, levels(o).voice) }; s.source.onended = () => { s.gains[3].disconnect(); if (speaking === s) { speaking = null; rest(); if (ended) ended(); } };
}
// While the balance moves, the voice speaks the first part of the opening over the background, so both can be heard changing.
// It speaks to the end of that part, and starts again if the balance is moved after that.
// at: in a paused sit, the second where it stopped. Then it says the last thing that was said, and the background ends with it.
let wanted = null, fetching = false;
export async function tryBalance(o, at) {
  wanted = o; level(o);
  if (fetching || (speaking && speaking.sample)) return;
  hush(0.3); const mine = talk; fetching = true;
  try {
    if (!preview) await trySound(o, at).catch(() => {});
    if (mine !== talk || !(await awake())) return;
    const rate = at === undefined ? ctx.sampleRate : PLAIN, x = o.voice === 'bell' ? bell(rate, 3) : at !== undefined ? await lastSaid(o, at) : (await decode(await fetched('voices/' + o.voice + '/1.mp3'), 1, rate)).getChannelData(0);
    if (mine === talk) { speak(x.map((v) => limit(v * VOICE_LEVEL)), wanted, true, rate, at === undefined ? null : () => endPreview(1.5)); level(wanted); }
  } finally { fetching = false; }
}
async function lastSaid(o, at) {
  const v = await voice(o.voice, PLAIN), cues = plan(o.minutes * 60, v, PAUSE, PLAIN, openAt(o)).slice(0, -1), said = cues.filter((c) => c.at <= at);
  return (said.length ? said[said.length - 1] : cues[0]).clip;
}
export function endSample() { if (fetching || (speaking && speaking.sample)) hush(1); }
// iPhone only lets sound start by itself after a tap has once started it, so this is called from the tap that opens the setup screen.
// playback: Web Audio alone would be silent while the phone's ring switch is off.
export function unlock() {
  run++; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* an older iPhone */ }
  hold().catch(() => {});
  try { ctx ||= new AudioContext(); ctx.resume().catch(() => {}); } catch (e) { ctx = null; }
}

export const sounding = () => !player.loop && !!url;
function silence() { run++; player.pause(); player.removeAttribute('src'); player.load(); if (url) URL.revokeObjectURL(url); url = track = null; }
export function stop() { hush(0.15); cut(); silence(); }

