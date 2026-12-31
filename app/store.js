// Mike's records. Everything stays on this phone.
//
// All records are one plain document, so an update can read any earlier version and a backup is the document itself:
//   { app, schema, rev, practices: [{ id, name, slot, shown, added, removed }],
//     days: { '2026-12-28': { meditate: 1, <practice id>: 1 } }, sits: [...], settings: {...} }
//
// Rules for later versions:
//   - Never rename the database, the stores, 'meditate' or an existing practice id.
//   - To change the format, raise SCHEMA and add a step to upgrade(). Keep fields you don't recognize.
//   - A day with nothing logged has no entry. The app never records a miss.
// The document is saved twice (IndexedDB and localStorage) and the copy with the higher rev wins when the app opens.
// The state at the start of each day of use is also kept, for the last 14 of them.
const DB = 'be-well', MIRROR = 'be-well-records', SCHEMA = 10;
export const MEDITATE = 'meditate';

export const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

const fresh = () => ({
  app: 'be-well', schema: SCHEMA, rev: 0, practices: [], days: {}, sits: [],
  settings: { theme: 'Fern', sound: 'none', voice: 'none', under: true, balance: 0, awake: true },
});
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

function upgrade(doc) {
  if (!(doc.schema >= 2)) {  // the tone controls changed
    doc.settings.toneClear = doc.settings.beat === 'clear'; delete doc.settings.beat; delete doc.settings.pitch;
    doc.schema = 2;
  }
  if (!(doc.schema >= 3)) {  // Six sounds left the list, so a last pick of one moves to its nearest. Past sits keep their names. Binaural tracks replaced the plain tones.
    doc.settings.sound = { rain: 'soft-rain', 'heavy-rain': 'soft-rain', drone: 'low-chords', pad: 'low-chords', tones: 'low-chords', bowls: 'ringing-bowls' }[doc.settings.sound] || doc.settings.sound;
    for (const k of ['toneLevel', 'tonePitch', 'toneBeat', 'toneClear']) delete doc.settings[k];
    doc.schema = 3;
  }
  if (!(doc.schema >= 4)) {  // Four voices left the list, so a last pick of one moves to the man or woman who stayed. Past sits keep their names.
    doc.settings.voice = { onyx: 'umbriel', flint: 'umbriel', heart: 'gacrux', marigold: 'gacrux' }[doc.settings.voice] || doc.settings.voice;
    doc.schema = 4;
  }
  if (!(doc.schema >= 5)) {  // One switch, under, replaced the choice of beat and its level. It used to be for My music only.
    if (doc.settings.sound !== 'mine' && doc.settings.beatTrack === 'none') doc.settings.under = false;
    else if (doc.settings.sound !== 'mine') doc.settings.under = true;
    for (const k of ['beatTrack', 'beatLevel', 'pause']) delete doc.settings[k];
    doc.schema = 5;
  }
  if (!(doc.schema >= 6)) {  // Four themes replaced nine, so a saved one moves to its nearest.
    doc.settings.theme = { Sage: 'Fern', Moss: 'Fern', Dawn: 'Coral', Shell: 'Coral', Reef: 'Coral', Dusk: 'Plum', Desert: 'Plum', Tide: 'Lagoon' }[doc.settings.theme] || doc.settings.theme;
    doc.schema = 6;
  }
  if (!(doc.schema >= 7)) {  // Coral left the list.
    if (doc.settings.theme === 'Coral') doc.settings.theme = 'Fern';
    doc.schema = 7;
  }
  if (!(doc.schema >= 8)) {  // My music left the app. Past sits keep what they played.
    if (doc.settings.sound === 'mine') doc.settings.sound = 'none';
    delete doc.settings.track; doc.schema = 8;
  }
  if (!(doc.schema >= 9)) {  // Gacrux left the list. Past sits keep the name.
    if (doc.settings.voice === 'gacrux') doc.settings.voice = 'monique';
    doc.schema = 9;
  }
  if (!(doc.schema >= 10)) {  // One balance replaced the voice's three levels. Each level lands where it sounds the same against the background.
    doc.settings.balance = { 0.7: 2, 1.35: -2 }[doc.settings.voiceLevel] || 0;
    delete doc.settings.voiceLevel; doc.schema = 10;
  }
  return doc;
}
function read(doc) {
  if (!isObject(doc) || doc.app !== 'be-well' || !isObject(doc.days)) return null;
  const base = fresh();
  return upgrade({
    ...base, ...doc, rev: Number(doc.rev) || 0,
    practices: (Array.isArray(doc.practices) ? doc.practices : []).filter((p) => isObject(p) && typeof p.id === 'string' && typeof p.name === 'string'),
    sits: (Array.isArray(doc.sits) ? doc.sits : []).filter((s) => isObject(s) && typeof s.id === 'string'),
    settings: { ...base.settings, ...(isObject(doc.settings) ? doc.settings : {}) },
  });
}

let db = null;
export let doc = fresh();

function openDb() {
  return new Promise((yes, no) => {
    const r = indexedDB.open(DB, 1);
    // 'tracks' held My music, which left in version 26. The store stays so that the database keeps its shape.
    r.onupgradeneeded = () => { for (const s of ['records', 'tracks']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; r.result.onclose = () => { db = null; }; yes(r.result); };
    r.onerror = () => no(r.error);
  });
}
async function run(store, mode, act) {
  db = db || await openDb();
  return new Promise((yes, no) => {
    const t = db.transaction(store, mode), r = act(t.objectStore(store));
    t.oncomplete = () => yes(r && r.result); t.onerror = t.onabort = () => no(t.error || Error('Storage failed'));
  });
}
const get = (store, key) => run(store, 'readonly', (s) => s.get(key));

export async function load() {
  let a = null, b = null;
  for (let i = 0; i < 2 && !a; i++) try { a = read(await get('records', 'doc')); break; } catch (e) { db = null; }
  try { b = read(JSON.parse(localStorage.getItem(MIRROR))); } catch (e) { /* no second copy */ }
  doc = a && b ? (b.rev > a.rev ? b : a) : a || b || fresh();
  if (a || b) snapshot(doc).catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return doc;
}
async function snapshot(d) {
  const key = 'day-' + dayKey(new Date());
  if (await get('records', key)) return;
  const copy = structuredClone(d);
  await run('records', 'readwrite', (s) => s.put(copy, key));
  const old = (await run('records', 'readonly', (s) => s.getAllKeys())).filter((k) => String(k).startsWith('day-')).sort().slice(0, -14);
  for (const k of old) await run('records', 'readwrite', (s) => s.delete(k));
}
let onFail = () => {};
export const whenSaveFails = (f) => { onFail = f; };
// Resolves to false only when neither copy could be written.
export async function save() {
  doc.rev += 1;
  let kept = false;
  try { localStorage.setItem(MIRROR, JSON.stringify(doc)); kept = true; } catch (e) { /* full or blocked: the other copy still counts */ }
  try { const copy = structuredClone(doc); await run('records', 'readwrite', (s) => s.put(copy, 'doc')); kept = true; } catch (e) { db = null; }
  if (!kept) onFail();
  return kept;
}

export const done = (id, key) => !!(doc.days[key] && doc.days[key][id]);
export function mark(id, key, on) {
  const day = { ...(doc.days[key] || {}) };
  if (on) day[id] = 1; else delete day[id];
  if (Object.keys(day).length) doc.days[key] = day; else delete doc.days[key];
  return save();
}

export const practices = () => doc.practices.filter((p) => !p.removed).sort((a, b) => a.slot - b.slot);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export function addPractice(name, max) {
  name = name.trim();
  const now = practices();
  if (!name || same(name, 'Meditate') || now.some((p) => same(p.name, name))) return 'taken';
  if (now.length >= max) return 'full';
  const slot = [0, 1, 2, 3].find((s) => !now.some((p) => p.slot === s));
  const old = doc.practices.find((p) => p.removed && same(p.name, name));
  if (old) Object.assign(old, { name, slot, shown: true, removed: null });
  else doc.practices.push({ id: 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, slot, shown: true, added: dayKey(new Date()), removed: null });
  save(); return 'ok';
}
export function renamePractice(id, name) {
  name = name.trim();
  if (!name || same(name, 'Meditate') || practices().some((p) => p.id !== id && same(p.name, name))) return false;
  doc.practices.find((p) => p.id === id).name = name; save(); return true;
}
export const marks = (id) => Object.values(doc.days).filter((d) => d[id]).length;
// Takes a practice off the phone with its marks. Every other mark stays.
export function erasePractice(id) {
  if (id === MEDITATE) return;
  for (const [key, day] of Object.entries(doc.days)) if (id in day) { const left = { ...day }; delete left[id]; if (Object.keys(left).length) doc.days[key] = left; else delete doc.days[key]; }
  doc.practices = doc.practices.filter((p) => p.id !== id); save();
}
// Takes it off the list but keeps its marks, which come back if the same name is added again.
export function removePractice(id) { doc.practices.find((p) => p.id === id).removed = dayKey(new Date()); save(); }

export function backup() {
  return new File([JSON.stringify({ ...doc, savedAt: new Date().toISOString() }, null, 1)], 'be-well-backup-' + dayKey(new Date()) + '.json', { type: 'application/json' });
}
// Adds a backup to what is here. Nothing on the phone is removed, so restoring twice or restoring an old file is safe.
export async function restore(text, max) {
  let from = null;
  try { from = read(JSON.parse(text)); } catch (e) { /* not a backup */ }
  if (!from) return false;
  const empty = !doc.practices.length && !Object.keys(doc.days).length, ids = {};
  for (const p of from.practices) {
    const here = doc.practices.find((q) => q.id === p.id) || doc.practices.find((q) => same(q.name, p.name));
    if (here) { ids[p.id] = here.id; continue; }
    const now = practices(), slot = [0, 1, 2, 3].find((s) => !now.some((q) => q.slot === s)), room = !p.removed && now.length < max;
    doc.practices.push({ ...p, slot: room ? (now.some((q) => q.slot === p.slot) ? slot : p.slot) : p.slot, removed: p.removed || (room ? null : dayKey(new Date())) });
    ids[p.id] = p.id;
  }
  for (const [key, day] of Object.entries(from.days)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(key) || !isObject(day)) continue;
    const to = { ...(doc.days[key] || {}) };
    for (const id of Object.keys(day)) if (day[id]) to[ids[id] || id] = 1;
    if (Object.keys(to).length) doc.days[key] = to;
  }
  const have = new Set(doc.sits.map((s) => s.id));
  doc.sits.push(...from.sits.filter((s) => !have.has(s.id)));
  doc.sits.sort((a, b) => String(a.started).localeCompare(String(b.started)));
  if (empty) doc.settings = { ...from.settings };
  return save();
}
