// Keeps the whole app on the phone so it opens with no connection.
// To publish a change: raise VERSION here and in app/config.js. If a sound or voice file changed, raise AUDIO too.
// /audio-test/ and /sounds/ share this web address, so this only answers for the files listed here and only
// removes caches of its own.
const VERSION = '23', AUDIO = '7';
const APP = [
  './', 'manifest.webmanifest',
  'app/app.js', 'app/audio.js', 'app/config.js', 'app/look.js', 'app/store.js', 'app/style.css', 'app/themes.css',
  'app/icon-fern-180.png', 'app/icon-fern-512.png',
  'app/fonts/nunito-latin.woff2', 'app/fonts/shippori-medium.woff2', 'app/fonts/shippori-semibold.woff2',
];
const SOUND = [
  ...['forest', 'trees', 'soft-rain', 'fire'].map((f) => `app/audio/beds/${f}.mp3`),
  ...['steady-hum', 'low-chords', 'ringing-bowls'].map((f) => `app/audio/beats/${f}.mp3`),
  ...['gacrux', 'umbriel', 'monique'].flatMap((v) => ['hello', '1', '2', '3', '4', '5', 'checkin', 'close'].map((f) => `app/audio/voices/${v}/${f}.mp3`)),
];
const CACHES = { ['be-well-app-' + VERSION]: APP, ['be-well-audio-' + AUDIO]: SOUND };
const full = (f) => new URL(f, self.registration.scope).href;
const homeOf = (url) => Object.keys(CACHES).find((c) => CACHES[c].some((f) => full(f) === url));

self.addEventListener('install', (e) => e.waitUntil((async () => {
  for (const [name, files] of Object.entries(CACHES)) {
    const c = await caches.open(name), have = new Set((await c.keys()).map((r) => r.url));
    await c.addAll(files.filter((f) => !have.has(full(f))).map((f) => new Request(full(f), { cache: 'reload' })));
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^be-well-(app|audio)-/.test(k) && !CACHES[k]) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = e.request.url.replace(/[?#].*$/, '').replace(/\/index\.html$/, '/'), name = homeOf(url);
  if (!name) return;
  e.respondWith(caches.open(name).then((c) => c.match(url)).then((hit) => hit || fetch(e.request)));
});
