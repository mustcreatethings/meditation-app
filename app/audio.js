// Builds a whole sit as one track before it starts, then plays it in a plain audio element. This is the method that kept
// playing with the phone locked: no timers, no mixing and no second sound while the phone sleeps.
//
// To keep long sits light, the background is mixed once as a loop of an even number of seconds, and the track is a list of pieces
// that point back at that loop. Only the parts with a voice or a fade are mixed separately.
import { SOUNDS, VOICES, HUM, PAUSE } from './config.js';

const PLAIN = 24000;  // samples per second
const BED_LEVEL = 0.055, BEAT_LEVEL = 1.35, LOOP = 180, VOICE_LEVEL = 1.5, BELL_LEVEL = 0.38 / VOICE_LEVEL, OPEN_AT = 6, FADE_IN = 4, FADE_OUT = 9;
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
export function plan(total, v, pause, rate) {
  const cues = []; let at = OPEN_AT;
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
export async function build(o) {
  const rate = PLAIN, total = o.minutes * 60;
  const l = await loop(o, rate), v = await voice(byId(VOICES, o.voice).id, rate);
  // With no sound and no voice, nothing would say that the time is up, so one bell does.
  if (o.sound === 'none' && o.voice === 'none') v.close = bell(rate, 1);
  const cues = plan(total, v, PAUSE, rate);
  // Whole-second spans that need mixing of their own, joined where they touch.
  const spans = [[0, FADE_IN], ...cues.map((c) => [Math.floor(c.at), Math.ceil(c.at + c.clip.length / rate)]), [total - FADE_OUT, total]].sort((a, b) => a[0] - b[0]);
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
    for (const c of cues) { const start = Math.round(c.at * rate) - from; for (let i = Math.max(0, -start); i < c.clip.length && start + i < n; i++) talk[start + i] += c.clip[i] * VOICE_LEVEL * o.voiceLevel; }
    for (let i = 0; i < n; i++) {
      const t = from + i, k = 2 * (t % period), g = Math.min(1, t / (FADE_IN * rate), (end - 1 - t) / (FADE_OUT * rate));
      pcm[2 * i] = limit(l.pcm[k] / 32767 * g + talk[i]) * 32767; pcm[2 * i + 1] = limit(l.pcm[k + 1] / 32767 * g + talk[i]) * 32767;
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
let url = null, ready = null, run = 0;
const keyOf = (o) => JSON.stringify([o.minutes, o.sound, o.under, o.voice, o.voiceLevel]);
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
function use(blob, repeat) { backdrop = ''; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); player.loop = repeat; player.src = url; }
// Call from a tap. If the mix isn't ready, a silent track holds the iPhone's permission to play until it is.
export async function begin(o, onBlocked) {
  const key = loopKeyOf(o, PLAIN), over = hasSound(o) && backdrop === key && !player.paused && loopKey === key ? carry(loopHeld) : null;
  if (!over) quiet();
  const mine = ++run, job = prepare(o), held = ready;
  if (over) { await over; if (mine !== run) return null; }
  if (held && held.track) use(held.track.blob, false); else use(new Blob([header(PLAIN * 40, PLAIN), new Int16Array(PLAIN * 20)], { type: 'audio/wav' }), true);
  let going = player.play();
  if (!(held && held.track)) {
    going.catch(() => {});
    const t = await job;
    if (mine !== run) return null;
    use(t.blob, false); going = player.play();
  }
  try { await going; } catch (e) { if (mine === run) { drop(0.1); onBlocked(); } }
  if (mine === run) meet(mine);
  return mine === run ? held.track : null;
}
// ---- from the setup screen into a sit ----
// The player can't play two tracks, and an iPhone can't fade it, so between the background on the setup screen and the sit's own
// track there was a silence. Web Audio carries the same background across it, from the same place in the loop, for as long as the
// sit takes to load. Then it fades out exactly as the sit's track fades in, so the level holds.
let bridge = null;
const CARRY = 30;  // seconds of background ready to go. A sit takes a few seconds to mix at most.
async function carry(l) {
  if (!ctx) { quiet(); return; }
  hush(0.5);
  try {
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
    if (ctx.state !== 'running' || player.paused) return;
    const n = CARRY * PLAIN, b = ctx.createBuffer(2, n, PLAIN), all = l.pcm.length / 2, a = b.getChannelData(0), c = b.getChannelData(1), at = Math.round((player.currentTime + 0.02) * PLAIN) % all;
    for (let i = 0; i < n; i++) { const k = 2 * ((at + i) % all); a[i] = l.pcm[k] / 32767; c[i] = l.pcm[k + 1] / 32767; }
    const source = ctx.createBufferSource(), gain = ctx.createGain(), now = ctx.currentTime;
    source.buffer = b; source.connect(gain).connect(ctx.destination);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(1, now + 0.06); gain.gain.setValueAtTime(1, now + CARRY - 2); gain.gain.linearRampToValueAtTime(0, now + CARRY);
    const me = bridge = { source, gain };
    source.onended = () => { gain.disconnect(); if (bridge === me) bridge = null; if (!bridge && !speaking) ctx.suspend().catch(() => {}); };
    source.start(); await new Promise((r) => setTimeout(r, 90));
  } catch (e) { /* the sit still starts, after a short silence */ }
}
function drop(seconds) {
  if (!bridge) return;
  const { source, gain } = bridge, now = ctx.currentTime, v = gain.gain.value; bridge = null;
  gain.gain.cancelScheduledValues(now); gain.gain.setValueAtTime(v, now); gain.gain.linearRampToValueAtTime(0, now + seconds); source.stop(now + seconds);
}
// Waits until the sit is really sounding, then fades the carried background out against the fade that is built into the sit's track.
async function meet(mine) {
  while (bridge && mine === run && !player.paused && !(player.currentTime > 0)) await new Promise((r) => setTimeout(r, 20));
  if (!bridge || mine !== run || player.paused) return;
  const from = Math.min(FADE_IN - 0.1, player.currentTime), left = FADE_IN - from, now = ctx.currentTime, { source, gain } = bridge;
  const curve = Float32Array.from({ length: 65 }, (_, i) => { const g = (from + left * i / 64) / FADE_IN; return Math.sqrt(Math.max(0, 1 - g * g)); });
  gain.gain.cancelScheduledValues(now); gain.gain.setValueCurveAtTime(curve, now, left); source.stop(now + left + 0.05);
}
player.addEventListener('pause', () => { if (sounding() && player.currentTime > 0) drop(0.1); });

// ---- trying sounds and voices on the setup screen ----
// The background plays in the player, and a voice says hello over it through Web Audio, so changing the voice never touches the
// background. Both are mixed at the levels a sit uses, because an iPhone ignores volume set on a player.
let ctx = null, speaking = null, talk = 0, backdrop = '';
const hasSound = (o) => o.sound !== 'none';
async function greeting(o, rate) {
  const x = o.voice === 'bell' ? bell(rate, 1) : (await decode(await fetched('voices/' + o.voice + '/greeting.mp3'), 1, rate)).getChannelData(0);
  return x.map((v) => limit(v * VOICE_LEVEL * o.voiceLevel));
}
function hush(fade = 0.06) {
  talk++;
  if (!speaking) return;
  const { source, gain } = speaking, now = ctx.currentTime; speaking = null;
  gain.gain.setValueAtTime(1, now); gain.gain.linearRampToValueAtTime(0, now + fade); source.stop(now + fade + 0.01);
}
function quiet() { if (speaking) speaking.gain.disconnect(); hush(); if (bridge) { bridge.gain.disconnect(); bridge = null; } if (ctx) ctx.suspend().catch(() => {}); }
export async function trySound(o) {
  if (!hasSound(o)) { silence(); return; }
  const rate = PLAIN, key = loopKeyOf(o, rate);
  if (key === backdrop && !player.paused) return;
  const mine = ++run, job = queue = queue.catch(() => {}).then(() => { if (mine !== run) throw Error('stale'); return loop(o, rate); });
  const l = await job;
  if (mine !== run) return;
  const start = l.pcm.slice(0, rate * 2), times = Math.ceil(1800 / l.seconds);  // the first second fades in, then half an hour before it repeats
  for (let i = 0; i < start.length; i++) start[i] *= (i >> 1) / rate;
  use(new Blob([header(l.blob.size * times, rate), start, l.blob.slice(start.byteLength), ...Array(times - 1).fill(l.blob)], { type: 'audio/wav' }), true);
  backdrop = key; await player.play();
}
export async function tryVoice(o) {
  hush();
  const mine = talk, over = hasSound(o);
  if (o.voice === 'none') { if (!over) silence(); return; }
  if (over) await trySound(o).catch(() => {});
  if (mine !== talk) return;
  if (over && ctx) {
    if (ctx.state !== 'running') await ctx.resume();
    const x = await greeting(o, ctx.sampleRate);
    if (mine !== talk) return;
    const b = ctx.createBuffer(1, x.length, ctx.sampleRate), source = ctx.createBufferSource(), gain = ctx.createGain();
    b.copyToChannel(x, 0); source.buffer = b; source.connect(gain).connect(ctx.destination);
    speaking = { source, gain }; source.onended = () => { if (speaking && speaking.source === source) speaking = null; };
    source.start(); return;
  }
  const turn = ++run, x = await greeting(o, PLAIN), pcm = new Int16Array(x.length * 2);
  if (mine !== talk || turn !== run) return;
  for (let i = 0; i < x.length; i++) pcm[2 * i] = pcm[2 * i + 1] = x[i] * 32767;
  use(new Blob([header(pcm.byteLength, PLAIN), pcm], { type: 'audio/wav' }), false); await player.play();
}
// iPhone only lets sound start by itself after a tap has once started it, so this is called from the tap that opens the setup screen.
export function unlock() {
  run++; use(new Blob([header(PLAIN / 5 * 4, PLAIN), new Int16Array(PLAIN / 5 * 2)], { type: 'audio/wav' }), false); player.play().catch(() => {});
  try { ctx ||= new AudioContext(); ctx.resume().catch(() => {}); } catch (e) { ctx = null; }  // without it, a voice says hello on its own
}

export const sounding = () => !player.loop && !!url;
function silence() { run++; backdrop = ''; player.pause(); player.removeAttribute('src'); player.load(); if (url) URL.revokeObjectURL(url); url = null; }
export function stop() { quiet(); silence(); }

